'use strict';
const asyncHandler   = require('../utils/asyncHandler');
const Account        = require('../model/Account');
const Contributor    = require('../model/Contributor');
const Outsider       = require('../model/Outsider');
const LoanRepayment  = require('../model/LoanRepayment');
const Cycle          = require('../model/Cycle');
const CycleEntry     = require('../model/CycleEntry');
const Group          = require('../model/Group');

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

// GET /api/v1/motshelo/dashboard/members
exports.memberBreakdown = asyncHandler(async (req, res) => {
    const rows = await Account.aggregate([
        { $match: { status: 'active' } },
        { $lookup: {
            from: 'contributors',
            localField: 'contributor',
            foreignField: '_id',
            as: 'contributor',
        }},
        { $unwind: '$contributor' },
        { $lookup: {
            from: 'cycleentries',
            localField: '_id',
            foreignField: 'account',
            as: 'entries',
        }},
        { $project: {
            name:               { $ifNull: ['$alias', '$contributor.fullName'] },
            totalContrib:       { $sum: '$entries.monthlyPremPaid' },
            totalMissedContrib: { $sum: '$entries.missedPrem' },
            missedPremInterest: { $round: [{ $sum: '$entries.latePenaltyInt' }, 2] },
            // Loan interest = new-loan interest (entry.interest) + carried-balance interest
            // (entry.carriedInterest, charged each cycle on the post-repayment balance).
            loanInterest:       { $round: [{ $sum: { $map: {
                input: '$entries',
                as:    'e',
                in:    { $add: [
                    { $ifNull: ['$$e.interest', 0] },
                    { $ifNull: ['$$e.carriedInterest', 0] },
                ] },
            }}}, 2] },
        }},
        { $addFields: {
            totalInterestsAccrued: { $round: [{ $add: ['$missedPremInterest', '$loanInterest'] }, 2] },
        }},
        { $sort: { name: 1 } },
    ]);

    res.json({ status: true, data: rows });
});

// GET /api/v1/motshelo/dashboard
exports.summary = asyncHandler(async (req, res) => {
    const now  = new Date();
    const year = now.getFullYear();

    const group              = await Group.findOne({ isActive: true });
    const activeAccounts     = await Account.countDocuments({ status: 'active' });
    const activeContributors = await Contributor.countDocuments({ isActive: true });
    const activeOutsiders    = await Outsider.countDocuments({ isActive: true });

    // All cycles for this year
    const cyclesThisYear = await Cycle.find({ year });
    const cycleIds       = cyclesThisYear.map(c => c._id);

    // Contributions collected + expected this year (from CycleEntry)
    const contribAgg = cycleIds.length
        ? await CycleEntry.aggregate([
              { $match: { cycle: { $in: cycleIds } } },
              { $group: {
                  _id:       null,
                  total:     { $sum: '$monthlyPremPaid' },
                  expected:  { $sum: '$monthlyPremDue' },
                  paidCount: { $sum: { $cond: [{ $eq: ['$contribStatus', 'paid'] }, 1, 0] } },
              }},
          ])
        : [];
    const totalContributionsYear    = contribAgg[0]?.total    ?? 0;
    const totalExpectedYear         = contribAgg[0]?.expected ?? 0;
    const contributionPaymentsCount = contribAgg[0]?.paidCount ?? 0;

    // Missed payments & penalties (from CycleEntry)
    const penaltyAgg = cycleIds.length
        ? await CycleEntry.aggregate([
              { $match: { cycle: { $in: cycleIds }, contribStatus: { $in: ['missed', 'partial'] } } },
              { $group: {
                  _id: null,
                  totalPenalties: { $sum: '$latePenaltyInt' },
                  missedCount: { $sum: { $cond: [{ $eq: ['$contribStatus', 'missed'] }, 1, 0] } },
              }},
          ])
        : [];
    const totalPenalties = penaltyAgg[0]?.totalPenalties ?? 0;
    const missedPayments = penaltyAgg[0]?.missedCount    ?? 0;

    // Outstanding balance and loan data from cycle entries (cycle-first architecture).
    // Current balances live in the MOST RECENT cycle — the open one if it exists,
    // otherwise the latest closed cycle. A closed cycle's net balance (total − repaid)
    // is exactly what carries forward as still-owed, so outstanding stays correct in
    // the gap between closing one cycle and opening the next.
    const latestCycle = await Cycle.findOne().sort({ year: -1, month: -1 });
    let activeLoans      = 0;
    let totalLoaned      = 0;
    let totalOutstanding = 0;

    if (latestCycle) {
        const entryAgg = await CycleEntry.aggregate([
            { $match: { cycle: latestCycle._id } },
            { $addFields: { netOutstanding: { $subtract: ['$total', { $ifNull: ['$repaymentPaid', 0] }] } } },
            { $group: {
                _id: null,
                totalOutstanding: { $sum: '$netOutstanding' },
                activeCount:      { $sum: { $cond: [{ $gt: ['$netOutstanding', 0] }, 1, 0] } },
            }},
        ]);
        totalOutstanding = entryAgg[0]?.totalOutstanding ?? 0;
        activeLoans      = entryAgg[0]?.activeCount      ?? 0;
    }

    // Total loaned out this year = sum of loanThisCycle across all cycles this year
    if (cycleIds.length) {
        const loanedAgg = await CycleEntry.aggregate([
            { $match: { cycle: { $in: cycleIds } } },
            { $group: { _id: null, total: { $sum: '$loanThisCycle' } } },
        ]);
        totalLoaned = loanedAgg[0]?.total ?? 0;
    }

    // Interest generated this year — new-loan interest + carried-balance interest + missed-
    // premium penalties (all group income) — counted across ALL cycles (open + closed),
    // whether already paid or still outstanding, so this matches the Member Interest Summary
    // and the settlement pool. Plus interest from standalone loan repayments.
    const cycleInterestAgg = cycleIds.length
        ? await CycleEntry.aggregate([
              { $match: { cycle: { $in: cycleIds } } },
              { $group: { _id: null,
                  interest:       { $sum: '$interest' },          // new-loan interest
                  carried:        { $sum: '$carriedInterest' },   // carried-balance interest (after repayment)
                  latePenaltyInt: { $sum: '$latePenaltyInt' },
              }},
          ])
        : [];
    const cycleInterest = (cycleInterestAgg[0]?.interest ?? 0)
        + (cycleInterestAgg[0]?.carried ?? 0)
        + (cycleInterestAgg[0]?.latePenaltyInt ?? 0);

    const standaloneInterestAgg = await LoanRepayment.aggregate([
        { $match: {
            repaidAt: {
                $gte: new Date(`${year}-01-01`),
                $lte: new Date(`${year}-12-31`),
            },
        }},
        { $group: { _id: null, totalInterest: { $sum: '$interestPart' }, totalRepaid: { $sum: '$amount' } } },
    ]);
    const standaloneInterest = standaloneInterestAgg[0]?.totalInterest ?? 0;
    const standaloneRepaid   = standaloneInterestAgg[0]?.totalRepaid   ?? 0;

    // Repayments paid via cycle entries this year
    const cycleRepaymentAgg = cycleIds.length
        ? await CycleEntry.aggregate([
              { $match: { cycle: { $in: cycleIds } } },
              { $group: { _id: null, total: { $sum: '$repaymentPaid' } } },
          ])
        : [];
    const cycleRepaid = cycleRepaymentAgg[0]?.total ?? 0;

    const totalInterestYear = cycleInterest + standaloneInterest;
    const totalRepaidYear   = cycleRepaid   + standaloneRepaid;

    // Available capital = YTD inflows (contributions + repayments) minus loans newly issued this year
    const availableCapital = Math.max(0, totalContributionsYear + totalRepaidYear - totalLoaned);

    // Per-account interest share (projection — total pool ÷ active accounts)
    const interestSharePerAccount = activeAccounts > 0
        ? Math.round((totalInterestYear / activeAccounts) * 100) / 100
        : 0;

    const minInterestPerAccount = group?.minInterestPerAccount ?? 500;

    // ── Per-cycle breakdown for trend charts ─────────────────────────────────
    const monthlyRawAgg = cycleIds.length
        ? await CycleEntry.aggregate([
              { $match: { cycle: { $in: cycleIds } } },
              { $group: {
                  _id:             '$cycle',
                  contributions:   { $sum: '$monthlyPremPaid' },
                  expectedContribs:{ $sum: '$monthlyPremDue' },
                  loansIssued:     { $sum: '$loanThisCycle' },
                  repayments:      { $sum: '$repaymentPaid' },
                  interest:        { $sum: { $add: ['$interest', '$latePenaltyInt'] } },
                  outstanding:     { $sum: { $subtract: ['$total', { $ifNull: ['$repaymentPaid', 0] }] } },
              }},
          ])
        : [];

    const cycleById = {};
    for (const c of cyclesThisYear) cycleById[c._id.toString()] = c;

    const monthlySeries = monthlyRawAgg
        .map(row => {
            const c = cycleById[row._id.toString()];
            if (!c) return null;
            return {
                month:            c.month,
                monthName:        MONTH_NAMES[c.month - 1],
                status:           c.status,
                contributions:    Math.round((row.contributions    ?? 0) * 100) / 100,
                expectedContribs: Math.round((row.expectedContribs ?? 0) * 100) / 100,
                loansIssued:      Math.round((row.loansIssued      ?? 0) * 100) / 100,
                repayments:       Math.round((row.repayments       ?? 0) * 100) / 100,
                interest:         Math.round((row.interest         ?? 0) * 100) / 100,
                outstanding:      Math.round((row.outstanding      ?? 0) * 100) / 100,
            };
        })
        .filter(Boolean)
        .sort((a, b) => a.month - b.month);

    res.json({
        status: true,
        data: {
            year,
            group: {
                name: group?.name,
                monthlyContribution: group?.monthlyContribution ?? 300,
                minInterestPerAccount,
            },
            members: {
                activeAccounts,
                activeContributors,
                activeOutsiders,
            },
            contributions: {
                totalCollected:  totalContributionsYear,
                totalExpected:   totalExpectedYear,
                paymentsCount:   contributionPaymentsCount,
                totalPenalties,
                missedPayments,
            },
            loans: {
                activeCount:      activeLoans,
                totalLoaned,
                totalOutstanding,
            },
            interest: {
                collectedYear:    totalInterestYear,
                sharePerAccount:  interestSharePerAccount,
                minPerAccount:    minInterestPerAccount,
            },
            capital: {
                available:      availableCapital,
                totalRepaidYear,
            },
            monthlySeries,
        },
    });
});
