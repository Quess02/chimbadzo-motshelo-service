'use strict';
const asyncHandler   = require('../utils/asyncHandler');
const Account        = require('../model/Account');
const Contributor    = require('../model/Contributor');
const Cycle          = require('../model/Cycle');
const CycleEntry     = require('../model/CycleEntry');
const LoanRepayment  = require('../model/LoanRepayment');
const YearSettlement = require('../model/YearSettlement');
const Group          = require('../model/Group');
const { settlementPayout } = require('../utils/motshelo.math');

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Return all cycles on or before the given year/month cutoff, oldest first.
 * Used by walkaway handlers so "as of date" is respected cycle-by-cycle.
 */
async function getCyclesUpTo(cutoffYear, cutoffMonth) {
    return Cycle.find({
        $or: [
            { year: { $lt: cutoffYear } },
            { year: cutoffYear, month: { $lte: cutoffMonth } },
        ],
    }).sort({ year: 1, month: 1 });
}

/**
 * Compute per-cycle interest stats from a pre-fetched list of cycle IDs.
 *
 * Returns:
 *   cycleStats         — { [cycleId]: { cycleInterest, count, accountSet } }
 *   standaloneInterest — interest from standalone LoanRepayments within the date window
 *   totalInterestPool  — cycleInterest total + standaloneInterest (for display)
 *
 * ALL cycles (open + closed) contribute to the interest pool: interest is "generated"
 * once it is charged, whether the borrower has paid it or it is still outstanding. This
 * keeps the pool in step with the Member Interest Summary and the dashboard.
 * Each cycle's interest is attributed only to accounts that have a CycleEntry in it,
 * so late-joiners naturally accumulate a share only from cycles they participated in.
 */
async function computeCycleStats(allCycles, cutoffDate) {
    const cycleIds = allCycles.map(c => c._id);

    const cycleStats = {};
    let totalCycleInterest = 0;

    if (cycleIds.length) {
        const agg = await CycleEntry.aggregate([
            { $match: { cycle: { $in: cycleIds } } },
            {
                $group: {
                    _id:            '$cycle',
                    interest:       { $sum: '$interest' },          // new-loan interest
                    carried:        { $sum: '$carriedInterest' },   // carried-balance interest (after repayment)
                    latePenaltyInt: { $sum: '$latePenaltyInt' },
                    count:          { $sum: 1 },
                    accountIds:     { $push: '$account' },
                },
            },
        ]);

        for (const row of agg) {
            // Interest generated this cycle = new-loan interest + carried-balance interest + penalties
            const cycleInterest = Math.round(((row.interest ?? 0) + (row.carried ?? 0) + (row.latePenaltyInt ?? 0)) * 100) / 100;
            totalCycleInterest += cycleInterest;
            cycleStats[row._id.toString()] = {
                cycleInterest,
                count:      row.count ?? 0,
                accountSet: new Set(row.accountIds.map(id => id.toString())),
            };
        }
    }

    // Standalone repayments — scoped to the same date window as the cycles
    const earliest  = allCycles.length ? allCycles[0] : null;
    const startDate = earliest ? new Date(`${earliest.year}-01-01`) : new Date(0);
    const endDate   = cutoffDate ?? new Date();

    const standaloneAgg = await LoanRepayment.aggregate([
        { $match: { repaidAt: { $gte: startDate, $lte: endDate } } },
        { $group: { _id: null, total: { $sum: '$interestPart' } } },
    ]);
    const standaloneInterest = standaloneAgg[0]?.total ?? 0;

    return {
        cycleStats,
        standaloneInterest,
        totalInterestPool: totalCycleInterest + standaloneInterest,
    };
}

/**
 * Compute the interest share for one account using cycle-by-cycle logic.
 *
 * For each closed cycle the account participated in, it receives
 *   cycleInterest / numberOfParticipantsInThatCycle
 *
 * Standalone LoanRepayment interest is not cycle-specific, so it is split
 * equally among all currently active accounts.
 */
function accountCycleInterestShare(accountId, cycleStats, standaloneInterest, activeAccounts) {
    const id = accountId.toString();
    let share = 0;

    for (const data of Object.values(cycleStats)) {
        if (data.accountSet.has(id) && data.count > 0) {
            share += data.cycleInterest / data.count;
        }
    }

    // Standalone interest — equal slice for every active account
    if (activeAccounts > 0) {
        share += standaloneInterest / activeAccounts;
    }

    return Math.round(share * 100) / 100;
}

/**
 * Outstanding loan balance for an account = the net amount still owed going into / within
 * the latest cycle, excluding any charges that belong to the current open period.
 *
 * • Open cycle  → takeover − repaymentPaid
 *     takeover already reflects the net balance from all prior cycles (prev total − prev repaid).
 *     Subtracting any repayments made so far this cycle gives the true remaining debt.
 *     We deliberately exclude the current cycle's accrued interest / missed-prem / penalty
 *     because those are still being settled and shouldn't inflate the outstanding figure.
 *
 * • Closed cycle → total − repaymentPaid
 *     All charges are finalised; the net balance is what rolls into the next cycle.
 */
/**
 * allowedCycleIds — when provided, only entries from those cycles are considered.
 * Pass the same scoped cycle IDs used for contributions so the outstanding figure
 * is consistent with the same date window (year-end or walkaway as-of-date).
 */
async function accountOutstanding(accountId, allowedCycleIds = null) {
    const query = { account: accountId };
    if (allowedCycleIds) query.cycle = { $in: allowedCycleIds };
    const entries = await CycleEntry.find(query).populate('cycle', 'year month status');
    if (!entries.length) return 0;
    entries.sort((a, b) => {
        const yearDiff = b.cycle.year - a.cycle.year;
        if (yearDiff !== 0) return yearDiff;
        return b.cycle.month - a.cycle.month;
    });
    const entry   = entries[0];
    const repaid  = entry.repaymentPaid ?? 0;
    const balance = entry.cycle?.status === 'open'
        ? (entry.takeover ?? 0) - repaid          // open: net loan balance only
        : (entry.total    ?? 0) - repaid;          // closed: all charges net of repayments
    return Math.max(0, Math.round(balance * 100) / 100);
}

/**
 * Contribution data for one account from CycleEntry records in the given cycle IDs.
 */
async function accountCycleData(accountId, cycleIds) {
    if (!cycleIds.length) {
        return {
            monthsContributed: 0,
            totalContributed:  0,
            totalMissedPrem:   0,
            totalRepaid:       0,
            totalPenaltiesPaid: 0,
            missedPremInterest: 0,
            loanInterest:       0,
        };
    }
    const entries = await CycleEntry.find({ account: accountId, cycle: { $in: cycleIds } });
    const monthsContributed  = entries.filter(e => e.contribStatus === 'paid').length;
    // A missed premium is the member's OWN deferred contribution (borrowed from the pot in
    // loan form). It is credited back as a contribution ONLY to the extent it has actually
    // been repaid — repayments clear the missed premium FIRST ("pay the missed prem first").
    // A member who still owes it gets no credit; the unpaid part stays a debt in `outstanding`
    // until paid. (The 30% penalty is NEVER credited — it's group income in the interest pool.)
    const premiumsPaid       = entries.reduce((s, e) => s + (e.monthlyPremPaid ?? 0), 0);
    const totalMissedPrem    = entries.reduce((s, e) => s + (e.missedPrem    ?? 0), 0);
    const totalRepaid        = entries.reduce((s, e) => s + (e.repaymentPaid ?? 0), 0);
    const missedPremRepaid   = Math.min(totalMissedPrem, totalRepaid);   // missed prem cleared first
    const totalContributed   = premiumsPaid + missedPremRepaid;
    const missedPremInterest = entries.reduce((s, e) => s + (e.latePenaltyInt    ?? 0), 0);
    // Loan interest = new-loan interest (entry.interest) + carried-balance interest
    // (entry.carriedInterest, charged each cycle on the post-repayment balance).
    const loanInterest       = Math.round(entries.reduce((s, e) =>
        s + (e.interest ?? 0) + (e.carriedInterest ?? 0), 0) * 100) / 100;
    return {
        monthsContributed,
        totalContributed,
        totalMissedPrem,
        missedPremRepaid,
        totalRepaid,
        totalPenaltiesPaid: missedPremInterest,
        missedPremInterest,
        loanInterest,
    };
}

// ── Year-end settlement preview ───────────────────────────────────────────────

// POST /api/v1/motshelo/settlements/preview
exports.preview = asyncHandler(async (req, res) => {
    const { year, accountId } = req.body;
    if (!year) return res.status(400).json({ status: false, message: 'year is required' });

    const group          = await Group.findOne({ isActive: true });
    const minInterest    = group?.minInterestPerAccount ?? 500;
    const activeAccounts = await Account.countDocuments({ status: 'active' });
    const cycles         = await Cycle.find({ year }).sort({ month: 1 });
    const cycleIds       = cycles.map(c => c._id);
    const yearEnd        = new Date(`${year}-12-31T23:59:59`);

    const { cycleStats, standaloneInterest, totalInterestPool } = await computeCycleStats(cycles, yearEnd);

    const filter   = accountId ? { _id: accountId } : { status: 'active' };
    const accounts = await Account.find(filter).populate('contributor', 'fullName');

    const results = await Promise.all(accounts.map(async (acct) => {
        const {
            monthsContributed, totalContributed, totalMissedPrem, missedPremRepaid, totalRepaid,
            totalPenaltiesPaid, missedPremInterest, loanInterest,
        } = await accountCycleData(acct._id, cycleIds);

        const outstanding = await accountOutstanding(acct._id, cycleIds);
        const isWalkaway  = acct.status === 'walkaway';

        // Cycle-by-cycle share — naturally reflects when the account joined.
        // Forfeit method gives walkaway accounts no interest.
        const interestShare = (isWalkaway && group?.walkawayMethod === 'forfeit')
            ? 0
            : accountCycleInterestShare(acct._id, cycleStats, standaloneInterest, activeAccounts);

        const payout       = settlementPayout(totalContributed, interestShare, outstanding);
        const belowMinimum = interestShare < minInterest;

        return {
            account:             { _id: acct._id, accountNumber: acct.accountNumber, alias: acct.alias },
            contributor:         acct.contributor,
            year,
            monthsContributed,
            totalContributed,
            totalMissedPrem,
            missedPremRepaid,
            totalRepaid,
            totalPenaltiesPaid,
            missedPremInterest,
            loanInterest,
            interestPool:        totalInterestPool,
            activeAccountsCount: activeAccounts,
            interestShare,
            outstandingLoanBalance: outstanding,
            payout,
            isWalkaway,
            belowMinimum,
        };
    }));

    res.json({ status: true, data: results });
});

// POST /api/v1/motshelo/settlements/confirm — save/finalise year-end settlements
exports.confirm = asyncHandler(async (req, res) => {
    const { year, accountIds } = req.body;
    if (!year) return res.status(400).json({ status: false, message: 'year is required' });

    const group          = await Group.findOne({ isActive: true });
    const activeAccounts = await Account.countDocuments({ status: 'active' });
    const cycles         = await Cycle.find({ year }).sort({ month: 1 });
    const cycleIds       = cycles.map(c => c._id);
    const yearEnd        = new Date(`${year}-12-31T23:59:59`);

    const { cycleStats, standaloneInterest, totalInterestPool } = await computeCycleStats(cycles, yearEnd);

    const filter   = accountIds?.length ? { _id: { $in: accountIds } } : { status: 'active' };
    const accounts = await Account.find(filter);

    const saved = await Promise.all(accounts.map(async (acct) => {
        const {
            monthsContributed, totalContributed, totalPenaltiesPaid,
        } = await accountCycleData(acct._id, cycleIds);

        const outstanding = await accountOutstanding(acct._id, cycleIds);
        const isWalkaway  = acct.status === 'walkaway';

        const interestShare = (isWalkaway && group?.walkawayMethod === 'forfeit')
            ? 0
            : accountCycleInterestShare(acct._id, cycleStats, standaloneInterest, activeAccounts);

        const payout = settlementPayout(totalContributed, interestShare, outstanding);

        const settlement = await YearSettlement.findOneAndUpdate(
            { account: acct._id, year },
            {
                monthsContributed, totalContributed, totalPenaltiesPaid,
                interestPool:        totalInterestPool,
                activeAccountsCount: activeAccounts,
                interestShare,
                outstandingLoanBalance: outstanding,
                payout,
                walkawayMethod: group?.walkawayMethod ?? 'prorated',
                isWalkaway,
                settledAt: new Date(),
                status:    'settled',
            },
            { upsert: true, new: true }
        );

        await Account.findByIdAndUpdate(acct._id, { status: 'settled' });
        return settlement;
    }));

    res.json({ status: true, data: saved });
});

// GET /api/v1/motshelo/settlements/:accountId — list settlements for an account
exports.listForAccount = asyncHandler(async (req, res) => {
    const settlements = await YearSettlement.find({ account: req.params.accountId })
        .populate('account', 'accountNumber alias')
        .sort({ year: -1 });
    res.json({ status: true, data: settlements });
});

// POST /api/v1/motshelo/settlements/walkaway — calculate walkaway package for one account
exports.walkaway = asyncHandler(async (req, res) => {
    const { accountId, asOfDate } = req.body;
    if (!accountId) return res.status(400).json({ status: false, message: 'accountId is required' });

    const account = await Account.findById(accountId).populate('contributor', 'fullName');
    if (!account) return res.status(404).json({ status: false, message: 'Account not found' });

    const group          = await Group.findOne({ isActive: true });
    const cutoff         = asOfDate ? new Date(asOfDate) : new Date();
    const cutoffYear     = cutoff.getFullYear();
    const cutoffMonth    = cutoff.getMonth() + 1;
    const activeAccounts = await Account.countDocuments({ status: 'active' });
    const cycles         = await getCyclesUpTo(cutoffYear, cutoffMonth);
    const cycleIds       = cycles.map(c => c._id);

    const { cycleStats, standaloneInterest, totalInterestPool } = await computeCycleStats(cycles, cutoff);

    const { monthsContributed, totalContributed, totalMissedPrem, missedPremRepaid, totalRepaid, missedPremInterest, loanInterest } =
        await accountCycleData(accountId, cycleIds);
    const outstanding = await accountOutstanding(accountId, cycleIds);

    // Cycle-by-cycle share reflects exactly which cycles this account participated in.
    // Forfeit method gives 0 for walkaways.
    const interestShare = group?.walkawayMethod === 'forfeit'
        ? 0
        : accountCycleInterestShare(accountId, cycleStats, standaloneInterest, activeAccounts);

    const payout = settlementPayout(totalContributed, interestShare, outstanding);

    res.json({
        status: true,
        data: {
            account:             { _id: account._id, accountNumber: account.accountNumber, alias: account.alias },
            contributor:         account.contributor,
            year:                cutoffYear,
            asOfDate:            cutoff,
            monthsContributed,
            totalContributed,
            totalMissedPrem,
            missedPremRepaid,
            totalRepaid,
            missedPremInterest,
            loanInterest,
            interestPool:        totalInterestPool,
            activeAccountsCount: activeAccounts,
            interestShare,
            outstandingLoanBalance: outstanding,
            payout,
            walkawayMethod: group?.walkawayMethod ?? 'prorated',
        },
    });
});

// POST /api/v1/motshelo/settlements/walkaway/contributor — walkaway for all accounts of a contributor
exports.walkawayContributor = asyncHandler(async (req, res) => {
    const { contributorId, asOfDate } = req.body;
    if (!contributorId) return res.status(400).json({ status: false, message: 'contributorId is required' });

    const contributor = await Contributor.findById(contributorId);
    if (!contributor) return res.status(404).json({ status: false, message: 'Contributor not found' });

    const accounts = await Account.find({ contributor: contributorId, status: { $in: ['active', 'walkaway'] } });

    const group          = await Group.findOne({ isActive: true });
    const cutoff         = asOfDate ? new Date(asOfDate) : new Date();
    const cutoffYear     = cutoff.getFullYear();
    const cutoffMonth    = cutoff.getMonth() + 1;
    const activeAccounts = await Account.countDocuments({ status: 'active' });
    const cycles         = await getCyclesUpTo(cutoffYear, cutoffMonth);
    const cycleIds       = cycles.map(c => c._id);
    const minInterest    = group?.minInterestPerAccount ?? 500;

    const { cycleStats, standaloneInterest, totalInterestPool } = await computeCycleStats(cycles, cutoff);

    const accountResults = await Promise.all(accounts.map(async (acct) => {
        const { monthsContributed, totalContributed, totalMissedPrem, missedPremRepaid, totalRepaid, missedPremInterest, loanInterest } =
            await accountCycleData(acct._id, cycleIds);
        const outstanding = await accountOutstanding(acct._id, cycleIds);

        // Cycle-by-cycle share; forfeit walkaway accounts get 0
        const interestShare = (acct.status === 'walkaway' && group?.walkawayMethod === 'forfeit')
            ? 0
            : accountCycleInterestShare(acct._id, cycleStats, standaloneInterest, activeAccounts);

        const payout               = settlementPayout(totalContributed, interestShare, outstanding);
        const totalInterestAccrued = missedPremInterest + loanInterest;

        return {
            account: { _id: acct._id, accountNumber: acct.accountNumber, alias: acct.alias },
            monthsContributed,
            totalContributed,
            totalMissedPrem,
            missedPremRepaid,
            totalRepaid,
            missedPremInterest,
            loanInterest,
            totalInterestAccrued,
            interestShare,
            outstandingLoanBalance: outstanding,
            payout,
            belowMinimum: totalInterestAccrued < minInterest,
        };
    }));

    const totals = accountResults.reduce(
        (t, r) => ({
            totalContributed:   t.totalContributed   + r.totalContributed,
            totalInterestShare: t.totalInterestShare + r.interestShare,
            totalOutstanding:   t.totalOutstanding   + r.outstandingLoanBalance,
            totalPayout:        t.totalPayout        + r.payout,
        }),
        { totalContributed: 0, totalInterestShare: 0, totalOutstanding: 0, totalPayout: 0 }
    );

    res.json({
        status: true,
        data: {
            contributor:          { _id: contributor._id, fullName: contributor.fullName },
            year:                 cutoffYear,
            asOfDate:             cutoff,
            accounts:             accountResults,
            totals,
            interestPool:         totalInterestPool,
            activeAccountsCount:  activeAccounts,
            walkawayMethod:       group?.walkawayMethod ?? 'prorated',
            minInterestPerAccount: minInterest,
        },
    });
});
