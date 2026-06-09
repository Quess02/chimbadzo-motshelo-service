'use strict';
const asyncHandler = require('../utils/asyncHandler');
const Cycle        = require('../model/Cycle');
const CycleEntry   = require('../model/CycleEntry');
const Account      = require('../model/Account');
const Group        = require('../model/Group');

// ── Helpers ───────────────────────────────────────────────────────────────────

// Refresh an entry's derived money fields IN MEMORY before we read entry.total in
// a response. The real guarantee lives in the CycleEntry pre-save hook
// (recomputeTotals) which re-derives interest/total on every save — this helper
// just keeps the in-memory copy in sync and optionally snapshots a fresh loanRate.
function recompute(entry, loanRate) {
    if (loanRate !== undefined && loanRate !== null) entry.loanRate = loanRate;
    entry.recomputeTotals();
}

/**
 * Derive contribStatus, missedPrem and latePenaltyInt from the paid amount.
 *
 *  paid >= due          → paid     — no shortfall
 *  0 < paid < due       → partial  — missedPrem = shortfall, penalty = shortfall × penaltyRate%
 *  paid === 0, pending  → pending  — no penalties yet
 *  paid === 0, other    → missed   — missedPrem = due, penalty = due × penaltyRate%
 *
 * Mutates entry in place; does NOT call recompute().
 */
function deriveContribFields(entry, due, penaltyRate) {
    const paid = entry.monthlyPremPaid ?? 0;

    if (paid >= due) {
        entry.contribStatus  = 'paid';
        entry.missedPrem     = 0;
        entry.latePenaltyInt = 0;
    } else if (paid > 0) {
        const shortfall      = Math.round((due - paid) * 100) / 100;
        entry.contribStatus  = 'partial';
        entry.missedPrem     = shortfall;
        entry.latePenaltyInt = Math.round(shortfall * (penaltyRate / 100) * 100) / 100;
    } else {
        // paid === 0: keep 'pending' until explicitly finalised, otherwise treat as missed
        if (entry.contribStatus === 'pending') {
            entry.missedPrem     = 0;
            entry.latePenaltyInt = 0;
        } else {
            entry.contribStatus  = 'missed';
            entry.missedPrem     = due;
            entry.latePenaltyInt = Math.round(due * (penaltyRate / 100) * 100) / 100;
        }
    }
}

/**
 * Get the takeover for an account when opening a new cycle.
 *
 * Takeover = previous cycle's net balance carried forward FLAT = (prior total − prior repayment).
 * It is NOT grown here — the carried-balance interest (10%) is charged within the new cycle, on
 * the balance AFTER that cycle's repayment (see CycleEntry.recomputeTotals → carriedInterest).
 * Charging it after repayment lets a member who services the interest hold their balance flat.
 *
 * Falls back to 0 for accounts with no prior cycle history (first cycle ever).
 */
async function getTakeover(accountId, loanRate = 10) { // eslint-disable-line no-unused-vars
    const lastClosed = await Cycle.findOne({ status: 'closed' }).sort({ year: -1, month: -1 });
    if (!lastClosed) return 0;

    const prevEntry = await CycleEntry.findOne({ cycle: lastClosed._id, account: accountId });
    if (!prevEntry) return 0;

    // Net balance carried forward = total owed minus what was repaid (flat).
    const net = prevEntry.total - (prevEntry.repaymentPaid ?? 0);
    return Math.round(Math.max(0, net) * 100) / 100;
}

// ── Cycles ─────────────────────────────────────────────────────────────────────

// GET /api/v1/motshelo/cycles — list all cycles, enriched with balance snapshots
exports.list = asyncHandler(async (_req, res) => {
    const cycles = await Cycle.find().sort({ year: -1, month: -1 });

    if (cycles.length === 0) return res.json({ status: true, data: [] });

    // One aggregation pass across ALL cycle entries
    const cycleIds = cycles.map(c => c._id);
    const aggResult = await CycleEntry.aggregate([
        { $match: { cycle: { $in: cycleIds } } },
        { $group: {
            _id:              '$cycle',
            totalPremiums:    { $sum: '$monthlyPremPaid' },
            totalLoaned:      { $sum: '$loanThisCycle' },
            totalRepayments:  { $sum: '$repaymentPaid' },
            totalOutstanding: { $sum: '$total' },
            totalTakeover:    { $sum: '$takeover' },
        }},
    ]);
    const statsMap = {};
    for (const s of aggResult) statsMap[String(s._id)] = s;

    // Walk cycles in chronological order to build a running cash balance
    const r2 = n => Math.round(n * 100) / 100;
    const sorted = [...cycles].sort(
        (a, b) => a.year !== b.year ? a.year - b.year : a.month - b.month
    );
    const snapshotMap = {};
    let runningBalance = 0;
    for (const c of sorted) {
        const s = statsMap[String(c._id)] ?? {};
        const openingBalance     = r2(runningBalance);
        const openingOutstanding = r2(s.totalTakeover   ?? 0);
        runningBalance += (s.totalPremiums ?? 0) + (s.totalRepayments ?? 0) - (s.totalLoaned ?? 0);
        const closingBalance     = c.status === 'closed' ? r2(runningBalance) : null;
        // closingOutstanding = gross total − repayments already made (gives net still owed)
        // This equals the sum of takeovers that will be carried into the NEXT cycle
        const closingOutstanding = c.status === 'closed'
            ? r2((s.totalOutstanding ?? 0) - (s.totalRepayments ?? 0))
            : null;
        snapshotMap[String(c._id)] = { openingBalance, openingOutstanding, closingBalance, closingOutstanding };
    }

    // Merge snapshots onto cycle documents
    const enriched = cycles.map(c => ({ ...c.toObject(), ...snapshotMap[String(c._id)] }));
    res.json({ status: true, data: enriched });
});

// GET /api/v1/motshelo/cycles/current — get the currently open cycle
exports.getCurrent = asyncHandler(async (_req, res) => {
    const cycle = await Cycle.findOne({ status: 'open' }).sort({ year: -1, month: -1 });
    if (!cycle) return res.json({ status: true, data: null });
    res.json({ status: true, data: cycle });
});

// POST /api/v1/motshelo/cycles/open — open a new cycle
exports.open = asyncHandler(async (req, res) => {
    // Guard: only one open cycle at a time
    const existing = await Cycle.findOne({ status: 'open' });
    if (existing) {
        return res.status(400).json({
            status: false,
            message: `Cycle ${existing.cycleNumber} is still open. Close it before opening a new one.`,
        });
    }

    const group    = await Group.findOne({ isActive: true });
    const due      = group?.monthlyContribution ?? 300;
    const loanRate = group?.contributorLoanRate ?? 10;

    // Default to next calendar month if not specified
    let { year, month } = req.body;
    if (!year || !month) {
        const last = await Cycle.findOne().sort({ year: -1, month: -1 });
        if (last) {
            month = last.month === 12 ? 1 : last.month + 1;
            year  = last.month === 12 ? last.year + 1 : last.year;
        } else {
            const now = new Date();
            year  = now.getFullYear();
            month = now.getMonth() + 1;
        }
    }

    // Guard: no duplicate
    const dup = await Cycle.findOne({ year, month });
    if (dup) return res.status(400).json({ status: false, message: `Cycle ${year}-${String(month).padStart(2,'0')} already exists.` });

    const cycle = await Cycle.create({ year, month, status: 'open', openedAt: new Date(), notes: req.body.notes });

    // Create one entry per active account
    const accounts = await Account.find({ status: 'active' });
    const entries  = await Promise.all(accounts.map(async (acct) => {
        const takeover = await getTakeover(acct._id, loanRate);
        const entry = new CycleEntry({
            cycle:          cycle._id,
            account:        acct._id,
            monthlyPremDue: due,
            loanRate,
            takeover,
        });
        recompute(entry, loanRate);
        return entry.save();
    }));

    res.status(201).json({ status: true, data: { cycle, entryCount: entries.length } });
});

// GET /api/v1/motshelo/cycles/:id/entries — get all entries for a cycle (the bulk table)
exports.getEntries = asyncHandler(async (req, res) => {
    const entries = await CycleEntry.find({ cycle: req.params.id })
        .populate({
            path: 'account',
            select: 'accountNumber alias contributor',
            populate: { path: 'contributor', select: 'fullName' },
        })
        .populate('loanRef', 'loanNumber principal balanceOutstanding')
        .sort({ 'account.accountNumber': 1 })
        .lean();

    // ── Previous-cycle breakdown ─────────────────────────────────────────────
    // For each entry that has a takeover > 0 attach a prevBreakdown showing
    // what the previous cycle's total was composed of.
    const thisCycle = await Cycle.findById(req.params.id).lean();
    let prevBreakdownMap = {};

    if (thisCycle) {
        // Find the closed cycle that immediately precedes this one (by year/month)
        const prevCycle = await Cycle.findOne({
            status: 'closed',
            $or: [
                { year: { $lt: thisCycle.year } },
                { year: thisCycle.year, month: { $lt: thisCycle.month } },
            ],
        }).sort({ year: -1, month: -1 }).lean();

        if (prevCycle) {
            const prevEntries = await CycleEntry
                .find({ cycle: prevCycle._id })
                .select('account takeover loanThisCycle interest missedPrem latePenaltyInt repaymentPaid total')
                .lean();

            prevEntries.forEach(pe => {
                prevBreakdownMap[String(pe.account)] = {
                    cycleNumber:    prevCycle.cycleNumber,
                    takeover:       pe.takeover,
                    loanThisCycle:  pe.loanThisCycle,
                    interest:       pe.interest,
                    missedPrem:     pe.missedPrem,
                    latePenaltyInt: pe.latePenaltyInt,
                    repaymentPaid:  pe.repaymentPaid ?? 0,
                    total:          pe.total,
                };
            });
        }
    }

    // Enrich each entry with prevBreakdown (only when a takeover exists)
    const enriched = entries.map(e => ({
        ...e,
        prevBreakdown: e.takeover > 0
            ? (prevBreakdownMap[String(e.account?._id)] ?? null)
            : null,
    }));

    // Totals row
    const totals = enriched.reduce((acc, e) => {
        acc.monthlyPremPaid  += e.monthlyPremPaid;
        acc.takeover         += e.takeover;
        acc.loanThisCycle    += e.loanThisCycle;
        acc.interest         += e.interest;
        acc.missedPrem       += e.missedPrem;
        acc.latePenaltyInt   += e.latePenaltyInt;
        acc.repaymentPaid    += e.repaymentPaid ?? 0;
        acc.total            += e.total;
        return acc;
    }, { monthlyPremPaid: 0, takeover: 0, loanThisCycle: 0, interest: 0, missedPrem: 0, latePenaltyInt: 0, repaymentPaid: 0, total: 0 });

    Object.keys(totals).forEach(k => { totals[k] = Math.round(totals[k] * 100) / 100; });

    res.json({ status: true, data: enriched, totals });
});

// PATCH /api/v1/motshelo/cycles/entries/:entryId — update a single entry
exports.updateEntry = asyncHandler(async (req, res) => {
    const entry = await CycleEntry.findById(req.params.entryId);
    if (!entry) return res.status(404).json({ status: false, message: 'Entry not found' });

    const cycle = await Cycle.findById(entry.cycle);
    if (cycle?.status === 'closed') {
        return res.status(400).json({ status: false, message: 'Cannot edit a closed cycle' });
    }

    const group        = await Group.findOne({ isActive: true });
    const penaltyRate  = group?.penaltyRate ?? 30;
    const loanRate     = group?.contributorLoanRate ?? 10;

    const { contribStatus, monthlyPremPaid, loanThisCycle, loanRef, takeover, repaymentPaid, notes } = req.body;

    if (monthlyPremPaid !== undefined) entry.monthlyPremPaid = monthlyPremPaid;
    if (loanThisCycle !== undefined)  entry.loanThisCycle   = loanThisCycle;
    if (loanRef !== undefined)        entry.loanRef          = loanRef;
    if (takeover !== undefined)       entry.takeover         = takeover;
    if (notes !== undefined)          entry.notes            = notes;
    // repaymentPaid is independent of monthlyPremPaid — clamp to [0, takeover]
    if (repaymentPaid !== undefined)  entry.repaymentPaid = Math.max(0, Math.min(repaymentPaid, entry.takeover));
    // Explicit 'missed' with no paid amount → force paid to 0 so deriveContribFields produces 'missed'
    if (contribStatus === 'missed' && monthlyPremPaid === undefined) entry.monthlyPremPaid = 0;

    // Derive contribStatus, missedPrem, latePenaltyInt from the effective paid amount
    deriveContribFields(entry, entry.monthlyPremDue, penaltyRate);

    recompute(entry, loanRate);
    await entry.save();
    res.json({ status: true, data: entry });
});

// PATCH /api/v1/motshelo/cycles/:id/bulk-contributions — mark multiple accounts paid/missed at once
exports.bulkContributions = asyncHandler(async (req, res) => {
    const cycle = await Cycle.findById(req.params.id);
    if (!cycle) return res.status(404).json({ status: false, message: 'Cycle not found' });
    if (cycle.status === 'closed') return res.status(400).json({ status: false, message: 'Cycle is closed' });

    const group       = await Group.findOne({ isActive: true });
    const penaltyRate = group?.penaltyRate ?? 30;
    const due         = group?.monthlyContribution ?? 300;
    const loanRate    = group?.contributorLoanRate ?? 10;

    // req.body.entries: [{ entryId, contribStatus, monthlyPremPaid?, loanThisCycle?, notes? }]
    const { entries: updates = [] } = req.body;
    const results = [];

    for (const u of updates) {
        const entry = await CycleEntry.findById(u.entryId);
        if (!entry || String(entry.cycle) !== String(cycle._id)) continue;

        if (u.monthlyPremPaid !== undefined) entry.monthlyPremPaid = u.monthlyPremPaid;
        if (u.loanThisCycle !== undefined)  entry.loanThisCycle  = u.loanThisCycle;
        if (u.takeover !== undefined)       entry.takeover       = u.takeover;
        if (u.notes !== undefined)          entry.notes          = u.notes;
        // repaymentPaid is independent of contribution — clamp to [0, takeover]
        if (u.repaymentPaid !== undefined)  entry.repaymentPaid = Math.max(0, Math.min(u.repaymentPaid, entry.takeover));
        // Legacy explicit-status support: translate to a paid amount so deriveContribFields works correctly
        if (u.contribStatus === 'missed' && u.monthlyPremPaid === undefined) entry.monthlyPremPaid = 0;
        if (u.contribStatus === 'paid'   && u.monthlyPremPaid === undefined) entry.monthlyPremPaid = due;

        deriveContribFields(entry, due, penaltyRate);

        recompute(entry, loanRate);
        await entry.save();
        results.push(entry);
    }

    res.json({ status: true, data: results, updated: results.length });
});

// POST /api/v1/motshelo/cycles/:id/sync
// Reconcile this open cycle: (1) add entries for any active accounts missing from
// it, and (2) recompute every existing entry's derived money fields so stored
// interest/total can never stay stale (e.g. left over from a prior close).
exports.sync = asyncHandler(async (req, res) => {
    const cycle = await Cycle.findById(req.params.id);
    if (!cycle) return res.status(404).json({ status: false, message: 'Cycle not found' });
    if (cycle.status === 'closed') return res.status(400).json({ status: false, message: 'Cannot sync a closed cycle' });

    const group    = await Group.findOne({ isActive: true });
    const due       = group?.monthlyContribution ?? 300;
    const loanRate  = group?.contributorLoanRate ?? 10;

    const [accounts, existingEntries] = await Promise.all([
        Account.find({ status: 'active' }),
        CycleEntry.find({ cycle: cycle._id }),
    ]);

    const existingIds = new Set(existingEntries.map(e => String(e.account)));
    const missing     = accounts.filter(a => !existingIds.has(String(a._id)));

    // (2) Heal existing entries — re-derive interest/total from current inputs.
    let healed = 0;
    await Promise.all(existingEntries.map(async (entry) => {
        const beforeInterest = entry.interest;
        const beforeTotal    = entry.total;
        recompute(entry, loanRate);
        if (entry.interest !== beforeInterest || entry.total !== beforeTotal || entry.isModified()) {
            healed++;
            await entry.save();
        }
    }));

    // (1) Add missing accounts.
    const newEntries = await Promise.all(missing.map(async (acct) => {
        const takeover = await getTakeover(acct._id, loanRate);
        const entry    = new CycleEntry({ cycle: cycle._id, account: acct._id, monthlyPremDue: due, loanRate, takeover });
        recompute(entry, loanRate);
        return entry.save();
    }));

    const parts = [];
    if (newEntries.length) parts.push(`added ${newEntries.length} account${newEntries.length !== 1 ? 's' : ''}`);
    if (healed)            parts.push(`recalculated ${healed} entr${healed !== 1 ? 'ies' : 'y'}`);
    const message = parts.length
        ? `Synced cycle ${cycle.cycleNumber}: ${parts.join(' and ')}.`
        : `Cycle ${cycle.cycleNumber} is already up to date.`;

    res.status(201).json({
        status:  true,
        data:    newEntries,
        added:   newEntries.length,
        healed,
        message,
    });
});

// POST /api/v1/motshelo/cycles/repair
// Idempotent, full rebuild of the denormalised money fields and the takeover chain
// across ALL cycles. For each account, walking cycles oldest→newest:
//   • takeover  ← previous cycle's corrected net (prev.total − prev.repaymentPaid)
//                 (the earliest entry keeps its stored takeover, so any legitimate
//                  opening balance is preserved)
//   • interest  ← loanThisCycle × loanRate%   (via the pre-save hook)
//   • total     ← takeover + loan + interest + missedPrem + latePenaltyInt
// This is the one-shot heal for data created before the pre-save invariant existed.
// Once run, the hook keeps everything consistent, so it should rarely be needed.
exports.repair = asyncHandler(async (req, res) => {
    const group    = await Group.findOne({ isActive: true });
    const loanRate = group?.contributorLoanRate ?? 10;
    const r2       = n => Math.round(n * 100) / 100;

    const cycles = await Cycle.find().sort({ year: 1, month: 1 });

    const prevByAccount  = {};   // accountId → that account's previous corrected entry
    let entriesFixed   = 0;
    let takeoversFixed = 0;

    for (const cycle of cycles) {
        const entries = await CycleEntry.find({ cycle: cycle._id });
        for (const entry of entries) {
            const aid            = String(entry.account);
            const beforeTakeover = entry.takeover;
            const beforeInterest = entry.interest;
            const beforeTotal    = entry.total;

            // Re-chain takeover from the previous cycle this account took part in (FLAT =
            // prior total − prior repayment). The 10% carried-balance interest is charged
            // within each cycle on the post-repayment balance (recomputeTotals), not here.
            // First appearance (no prev) keeps its stored takeover untouched.
            const prev = prevByAccount[aid];
            if (prev) {
                entry.takeover = Math.max(0, r2((prev.total ?? 0) - (prev.repaymentPaid ?? 0)));
            }

            entry.loanRate = loanRate;
            entry.recomputeTotals();   // interest + total (same logic the hook enforces)

            if (entry.takeover !== beforeTakeover) takeoversFixed++;
            if (entry.takeover !== beforeTakeover || entry.interest !== beforeInterest || entry.total !== beforeTotal) {
                entriesFixed++;
                await entry.save();
            }
            prevByAccount[aid] = entry;
        }
    }

    res.json({
        status: true,
        model: `compounding ${loanRate}%/cycle`,
        message: `Repair complete (compounding ${loanRate}%/cycle): recomputed ${entriesFixed} entr${entriesFixed !== 1 ? 'ies' : 'y'}, re-chained ${takeoversFixed} takeover${takeoversFixed !== 1 ? 's' : ''}.`,
        entriesFixed,
        takeoversFixed,
    });
});

// GET /api/v1/motshelo/cycles/:id/ledger
// Full balance breakdown for every account — matches the spreadsheet columns:
// Monthly Prem | Takeover | Loan | Interest | Missed Prem | Late Penalty Int | Gross Owed | Repaid | Outstanding
// Returns both a "cycle" scope (this cycle only) and a "toDate" scope
// (cumulative sum across all closed cycles up to and including this one).
exports.getCycleLedger = asyncHandler(async (req, res) => {
    const targetCycle = await Cycle.findById(req.params.id).lean();
    if (!targetCycle) return res.status(404).json({ status: false, message: 'Cycle not found' });

    const closedPrior = await Cycle.find({
        status: 'closed',
        $or: [
            { year: { $lt: targetCycle.year } },
            { year: targetCycle.year, month: { $lte: targetCycle.month } },
        ],
    }).lean();

    const allCycleIds = closedPrior.map(c => c._id);
    if (!closedPrior.some(c => String(c._id) === String(targetCycle._id))) {
        allCycleIds.push(targetCycle._id);
    }

    const allEntries = await CycleEntry.find({ cycle: { $in: allCycleIds } })
        .populate({
            path: 'account',
            select: 'accountNumber alias contributor',
            populate: { path: 'contributor', select: 'fullName' },
        })
        .lean();

    const thisCycleId = String(targetCycle._id);

    const blankRow = () => ({
        monthlyPremPaid: 0, takeover: 0, loanThisCycle: 0,
        interest: 0, missedPrem: 0, latePenaltyInt: 0, total: 0,
        repaymentPaid: 0,
    });

    const byAccountCycle  = {};
    const byAccountToDate = {};
    const accountMeta     = {};

    for (const entry of allEntries) {
        const acct = entry.account;
        if (!acct) continue;
        const aid = String(acct._id);

        if (!accountMeta[aid]) {
            const contrib = acct.contributor ?? {};
            accountMeta[aid] = {
                accountId:       aid,
                accountNumber:   acct.accountNumber,
                alias:           acct.alias ?? null,
                contributorId:   String(contrib._id ?? ''),
                contributorName: contrib.fullName ?? '—',
            };
        }
        if (!byAccountCycle[aid])  byAccountCycle[aid]  = blankRow();
        if (!byAccountToDate[aid]) byAccountToDate[aid] = blankRow();

        const fields = ['monthlyPremPaid', 'takeover', 'loanThisCycle', 'interest', 'missedPrem', 'latePenaltyInt', 'total', 'repaymentPaid'];
        const vals   = fields.reduce((o, k) => { o[k] = entry[k] ?? 0; return o; }, {});

        for (const k of fields) byAccountToDate[aid][k] += vals[k];
        if (String(entry.cycle) === thisCycleId) {
            for (const k of fields) byAccountCycle[aid][k] += vals[k];
        }
    }

    function buildOutput(byAccount, meta) {
        const r2        = n => Math.round(n * 100) / 100;
        const sumFields = ['monthlyPremPaid', 'takeover', 'loanThisCycle', 'interest', 'missedPrem', 'latePenaltyInt', 'total', 'repaymentPaid'];

        const rows = Object.entries(byAccount).map(([aid, stats]) => {
            const base = { ...(meta[aid] ?? {}), ...sumFields.reduce((o, k) => { o[k] = r2(stats[k]); return o; }, {}) };
            base.outstanding = r2(base.total - base.repaymentPaid);
            return base;
        });

        // Group by contributor
        const contribMap = {};
        for (const row of rows) {
            const cid = row.contributorId || '__unknown__';
            if (!contribMap[cid]) {
                contribMap[cid] = {
                    contributorId: cid, contributorName: row.contributorName, accountCount: 0, ...blankRow(),
                };
            }
            contribMap[cid].accountCount++;
            for (const k of sumFields) contribMap[cid][k] += row[k];
        }
        const byContributor = Object.values(contribMap).map(cr => {
            const base = { ...cr, ...sumFields.reduce((o, k) => { o[k] = r2(cr[k]); return o; }, {}) };
            base.outstanding = r2(base.total - base.repaymentPaid);
            return base;
        });

        const groupTotals = rows.reduce((t, r) => {
            for (const k of sumFields) t[k] += r[k]; return t;
        }, blankRow());
        for (const k of sumFields) groupTotals[k] = r2(groupTotals[k]);
        groupTotals.outstanding = r2(groupTotals.total - groupTotals.repaymentPaid);

        return { groupTotals, byAccount: rows, byContributor };
    }

    res.json({
        status: true,
        data: {
            cycleNumber: targetCycle.cycleNumber,
            cycle:  buildOutput(byAccountCycle,  accountMeta),
            toDate: buildOutput(byAccountToDate, accountMeta),
        },
    });
});

// GET /api/v1/motshelo/cycles/:id/attribution
// Returns repayment attribution for this cycle AND cumulative "to date"
// (all closed cycles chronologically up to and including this one).
// Since repayments don't record what obligation they go toward we improvise:
// each cycle entry's repaymentPaid is proportionally split across that cycle's
// obligation buckets (loan, missedPrem, latePenaltyInt, interest) by weight.
exports.getAttribution = asyncHandler(async (req, res) => {
    const targetCycle = await Cycle.findById(req.params.id).lean();
    if (!targetCycle) return res.status(404).json({ status: false, message: 'Cycle not found' });

    // All cycles whose data should be included: closed cycles up to this month
    // plus the target cycle itself (whether open or closed).
    const closedPrior = await Cycle.find({
        status: 'closed',
        $or: [
            { year: { $lt: targetCycle.year } },
            { year: targetCycle.year, month: { $lte: targetCycle.month } },
        ],
    }).lean();

    const targetInClosed = closedPrior.some(c => String(c._id) === String(targetCycle._id));
    const allCycleIds = closedPrior.map(c => c._id);
    if (!targetInClosed) allCycleIds.push(targetCycle._id);

    // Fetch entries for all relevant cycles in one query
    const allEntries = await CycleEntry.find({ cycle: { $in: allCycleIds } })
        .populate({
            path: 'account',
            select: 'accountNumber alias contributor',
            populate: { path: 'contributor', select: 'fullName' },
        })
        .lean();

    // Separate entries for "this cycle" vs "all cycles up to date"
    const thisCycleId = String(targetCycle._id);

    function attributionRow() {
        return { interestAccrued: 0, totalRepaid: 0, towardLoan: 0, towardMissedPrem: 0, towardPenalty: 0, towardLoanInterest: 0 };
    }

    const byAccountCycle  = {}; // accountId → attributionRow (this cycle only)
    const byAccountToDate = {}; // accountId → attributionRow (cumulative)
    const accountMeta     = {}; // accountId → { accountNumber, alias, contributorId, contributorName }

    for (const entry of allEntries) {
        const acct = entry.account;
        if (!acct) continue;
        const aid = String(acct._id);

        if (!accountMeta[aid]) {
            const contrib = acct.contributor ?? {};
            accountMeta[aid] = {
                accountId:       aid,
                accountNumber:   acct.accountNumber,
                alias:           acct.alias ?? null,
                contributorId:   String(contrib._id ?? ''),
                contributorName: contrib.fullName ?? '—',
            };
        }
        if (!byAccountCycle[aid])  byAccountCycle[aid]  = attributionRow();
        if (!byAccountToDate[aid]) byAccountToDate[aid] = attributionRow();

        const loan    = entry.loanThisCycle  ?? 0;
        const missed  = entry.missedPrem     ?? 0;
        const penalty = entry.latePenaltyInt ?? 0;
        const intAmt  = entry.interest       ?? 0;
        const repaid  = entry.repaymentPaid  ?? 0;

        const obligations = loan + missed + penalty + intAmt;
        const ratio       = obligations > 0 ? Math.min(1, repaid / obligations) : 0;

        const r2 = n => Math.round(n * 100) / 100;

        const delta = {
            interestAccrued:   intAmt,
            totalRepaid:       repaid,
            towardLoan:        r2(loan    * ratio),
            towardMissedPrem:  r2(missed  * ratio),
            towardPenalty:     r2(penalty * ratio),
            towardLoanInterest: r2(intAmt  * ratio),
        };

        // Accumulate into to-date totals always
        for (const k of Object.keys(delta)) byAccountToDate[aid][k] += delta[k];

        // Only accumulate into cycle totals if this entry belongs to the target cycle
        if (String(entry.cycle) === thisCycleId) {
            for (const k of Object.keys(delta)) byAccountCycle[aid][k] += delta[k];
        }
    }

    function buildOutput(byAccount, meta) {
        const rows = Object.entries(byAccount).map(([aid, stats]) => {
            const m = meta[aid] ?? {};
            const r2 = n => Math.round(n * 100) / 100;
            return {
                ...m,
                interestAccrued:    r2(stats.interestAccrued),
                totalRepaid:        r2(stats.totalRepaid),
                towardLoan:         r2(stats.towardLoan),
                towardMissedPrem:   r2(stats.towardMissedPrem),
                towardPenalty:      r2(stats.towardPenalty),
                towardLoanInterest: r2(stats.towardLoanInterest),
            };
        });

        // Group by contributor
        const contribMap = {};
        for (const row of rows) {
            const cid = row.contributorId || '__unknown__';
            if (!contribMap[cid]) {
                contribMap[cid] = {
                    contributorId: cid, contributorName: row.contributorName, accountCount: 0,
                    interestAccrued: 0, totalRepaid: 0, towardLoan: 0,
                    towardMissedPrem: 0, towardPenalty: 0, towardLoanInterest: 0,
                };
            }
            const cr = contribMap[cid];
            cr.accountCount++;
            for (const k of ['interestAccrued','totalRepaid','towardLoan','towardMissedPrem','towardPenalty','towardLoanInterest']) {
                cr[k] += row[k];
            }
        }

        const r2 = n => Math.round(n * 100) / 100;
        const byContributor = Object.values(contribMap).map(cr => ({
            ...cr,
            interestAccrued:    r2(cr.interestAccrued),
            totalRepaid:        r2(cr.totalRepaid),
            towardLoan:         r2(cr.towardLoan),
            towardMissedPrem:   r2(cr.towardMissedPrem),
            towardPenalty:      r2(cr.towardPenalty),
            towardLoanInterest: r2(cr.towardLoanInterest),
        }));

        const groupTotals = rows.reduce((t, r) => {
            for (const k of Object.keys(t)) t[k] += r[k];
            return t;
        }, { interestAccrued: 0, totalRepaid: 0, towardLoan: 0, towardMissedPrem: 0, towardPenalty: 0, towardLoanInterest: 0 });

        for (const k of Object.keys(groupTotals)) groupTotals[k] = r2(groupTotals[k]);

        return { groupTotals, byAccount: rows, byContributor };
    }

    res.json({
        status: true,
        data: {
            cycleNumber: targetCycle.cycleNumber,
            cycle:  buildOutput(byAccountCycle,  accountMeta),
            toDate: buildOutput(byAccountToDate, accountMeta),
        },
    });
});

// POST /api/v1/motshelo/cycles/:id/close — save final drafts + apply interest + close
exports.close = asyncHandler(async (req, res) => {
    const cycle = await Cycle.findById(req.params.id);
    if (!cycle) return res.status(404).json({ status: false, message: 'Cycle not found' });
    if (cycle.status === 'closed') return res.status(400).json({ status: false, message: 'Cycle already closed' });

    const group      = await Group.findOne({ isActive: true });
    const loanRate   = group?.contributorLoanRate ?? 10;
    const penaltyRate = group?.penaltyRate ?? 30;
    const due         = group?.monthlyContribution ?? 300;

    // 1. Persist any final draft entries passed with the close request
    const { entries: draftUpdates = [], notes } = req.body;
    for (const u of draftUpdates) {
        const entry = await CycleEntry.findById(u.entryId);
        if (!entry || String(entry.cycle) !== String(cycle._id)) continue;
        if (u.monthlyPremPaid !== undefined) entry.monthlyPremPaid = u.monthlyPremPaid;
        if (u.loanThisCycle !== undefined)   entry.loanThisCycle   = u.loanThisCycle;
        if (u.takeover !== undefined)        entry.takeover        = u.takeover;
        if (u.notes !== undefined)           entry.notes           = u.notes;
        if (u.repaymentPaid !== undefined)   entry.repaymentPaid   = Math.max(0, Math.min(u.repaymentPaid, entry.takeover));
        // At close, pending entries with no payment are finalised as missed
        if (entry.contribStatus === 'pending' && !entry.monthlyPremPaid) entry.contribStatus = 'missed';
        deriveContribFields(entry, due, penaltyRate);
        recompute(entry, loanRate);
        await entry.save();
    }

    // 2. Finalise any still-pending entries as missed, then lock interest on all.
    //    Interest is recomputed fresh from the final loan amount (close rejects an
    //    already-closed cycle, so every entry here is open and charged exactly once).
    const allEntries = await CycleEntry.find({ cycle: cycle._id });
    for (const entry of allEntries) {
        // Entries that were never touched remain 'pending' — finalise them as missed at close
        if (entry.contribStatus === 'pending') {
            entry.contribStatus = 'missed';
            deriveContribFields(entry, due, penaltyRate);
        }

        // Charge interest on the new loan (interest = loanThisCycle × rate), refreshing total.
        recompute(entry, loanRate);
        entry.interestCharged = true;        // display flag: cycle is now closed
        await entry.save();
    }

    // 3. Close
    cycle.status   = 'closed';
    cycle.closedAt = new Date();
    if (notes) cycle.notes = notes;
    await cycle.save();

    res.json({ status: true, data: cycle, message: `Cycle ${cycle.cycleNumber} closed. Interest applied to ${allEntries.length} accounts.` });
});
