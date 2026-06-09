'use strict';
const asyncHandler         = require('../utils/asyncHandler');
const Account              = require('../model/Account');
const Contributor          = require('../model/Contributor');
const MonthlyContribution  = require('../model/MonthlyContribution');
const Loan                 = require('../model/Loan');
const Group                = require('../model/Group');
const Cycle                = require('../model/Cycle');
const CycleEntry           = require('../model/CycleEntry');
const { missedContributionPenalty } = require('../utils/motshelo.math');

// GET /api/v1/motshelo/accounts
exports.list = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, search, status, contributor } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (contributor) filter.contributor = contributor;

    const accounts = await Account.find(filter)
        .populate('contributor', 'fullName cellNumber')
        .sort({ accountNumber: 1 })
        .skip((page - 1) * limit)
        .limit(Number(limit));

    const total = await Account.countDocuments(filter);
    res.json({ status: true, data: accounts, total, page: Number(page), limit: Number(limit) });
});

// GET /api/v1/motshelo/accounts/:id
exports.get = asyncHandler(async (req, res) => {
    const account = await Account.findById(req.params.id)
        .populate('contributor', 'fullName cellNumber email');
    if (!account) return res.status(404).json({ status: false, message: 'Account not found' });

    const contributions = await MonthlyContribution.find({ account: account._id }).sort({ year: 1, month: 1 });
    const activeLoans   = await Loan.find({ account: account._id, status: 'active' });
    const totalOutstanding = activeLoans.reduce((s, l) => s + l.balanceOutstanding, 0);

    res.json({ status: true, data: { account, contributions, activeLoans, totalOutstanding } });
});

// POST /api/v1/motshelo/accounts
exports.create = asyncHandler(async (req, res) => {
    const { contributor, alias, joinDate } = req.body;
    if (!contributor) return res.status(400).json({ status: false, message: 'contributor is required' });

    const contrib = await Contributor.findById(contributor);
    if (!contrib) return res.status(404).json({ status: false, message: 'Contributor not found' });

    const account = await Account.create({ contributor, alias, joinDate });
    res.status(201).json({ status: true, data: account });
});

// PUT /api/v1/motshelo/accounts/:id
exports.update = asyncHandler(async (req, res) => {
    const account = await Account.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!account) return res.status(404).json({ status: false, message: 'Account not found' });
    res.json({ status: true, data: account });
});

// ── Contributions ─────────────────────────────────────────────────────────────

// POST /api/v1/motshelo/accounts/:id/contributions  — record a monthly contribution
exports.recordContribution = asyncHandler(async (req, res) => {
    const { year, month, amountPaid, paidAt, notes } = req.body;
    if (!year || !month) return res.status(400).json({ status: false, message: 'year and month are required' });

    const group = await Group.findOne({ isActive: true });
    const due   = group?.monthlyContribution ?? 300;

    let contrib = await MonthlyContribution.findOne({ account: req.params.id, year, month });
    if (!contrib) {
        contrib = new MonthlyContribution({ account: req.params.id, year, month, amountDue: due });
    }
    contrib.amountPaid = amountPaid ?? due;
    contrib.paidAt     = paidAt ? new Date(paidAt) : new Date();
    contrib.status     = 'paid';
    contrib.notes      = notes;
    await contrib.save();
    res.json({ status: true, data: contrib });
});

// POST /api/v1/motshelo/accounts/:id/contributions/miss — mark a month as missed + apply penalty
exports.markMissed = asyncHandler(async (req, res) => {
    const { year, month, notes } = req.body;
    if (!year || !month) return res.status(400).json({ status: false, message: 'year and month are required' });

    const group   = await Group.findOne({ isActive: true });
    const due     = group?.monthlyContribution ?? 300;
    const penalty = missedContributionPenalty(due, group?.penaltyRate ?? 30);

    let contrib = await MonthlyContribution.findOne({ account: req.params.id, year, month });
    if (!contrib) {
        contrib = new MonthlyContribution({ account: req.params.id, year, month, amountDue: due });
    }
    contrib.status  = 'missed';
    contrib.penalty = penalty;
    contrib.notes   = notes;
    await contrib.save();
    res.json({ status: true, data: contrib, message: `Penalty of ${penalty} applied` });
});

// POST /api/v1/motshelo/accounts/:id/backfill-cycles
exports.backfillCycles = asyncHandler(async (req, res) => {
    const { id: accountId } = req.params;

    const account = await Account.findById(accountId);
    if (!account) return res.status(404).json({ status: false, message: 'Account not found' });

    const group          = await Group.findOne({ isActive: true });
    const due            = group?.monthlyContribution ?? 300;
    const penaltyRate    = group?.penaltyRate ?? 30;
    const missedPrem     = due;
    const latePenaltyInt = Math.round(due * (penaltyRate / 100) * 100) / 100;

    // All closed cycles, oldest first
    const closedCycles = await Cycle.find({ status: 'closed' }).sort({ year: 1, month: 1 });

    // Find which closed cycles this account is already enrolled in
    const existing    = await CycleEntry.find({ account: accountId, cycle: { $in: closedCycles.map(c => c._id) } });
    const existingIds = new Set(existing.map(e => String(e.cycle)));
    const missing     = closedCycles.filter(c => !existingIds.has(String(c._id)));

    if (missing.length === 0) {
        return res.json({ status: true, added: 0, cycles: [], message: 'Account already has entries for all closed cycles.' });
    }

    // Chain entries: each cycle's total becomes the next cycle's takeover
    let runningTotal = 0;
    const addedCycles = [];

    for (const cycle of missing) {
        const total = Math.round((runningTotal + missedPrem + latePenaltyInt) * 100) / 100;

        await CycleEntry.create({
            cycle:           cycle._id,
            account:         accountId,
            monthlyPremDue:  due,
            monthlyPremPaid: 0,
            contribStatus:   'missed',
            takeover:        runningTotal,
            missedPrem,
            latePenaltyInt,
            total,
        });

        addedCycles.push(cycle.cycleNumber);
        runningTotal = total;
    }

    // Add account to the currently open cycle if not already present
    const openCycle = await Cycle.findOne({ status: 'open' });
    if (openCycle) {
        const inOpen = await CycleEntry.findOne({ cycle: openCycle._id, account: accountId });
        if (!inOpen) {
            await CycleEntry.create({
                cycle:           openCycle._id,
                account:         accountId,
                monthlyPremDue:  due,
                monthlyPremPaid: 0,
                contribStatus:   'pending',
                takeover:        runningTotal,
                total:           runningTotal,
            });
        }
    }

    res.status(201).json({
        status:  true,
        added:   addedCycles.length,
        cycles:  addedCycles,
        message: `Backfilled ${addedCycles.length} cycle(s) as missed premium.`,
    });
});

// GET /api/v1/motshelo/accounts/:id/entries — all CycleEntry rows for this account
exports.getAccountEntries = asyncHandler(async (req, res) => {
    const entries = await CycleEntry.find({ account: req.params.id })
        .populate({ path: 'cycle', select: 'cycleNumber year month status openedAt closedAt' })
    entries.sort((a, b) => {
        if (b.cycle.year !== a.cycle.year) return b.cycle.year - a.cycle.year
        return b.cycle.month - a.cycle.month
    })
    res.json({ status: true, data: entries })
})

// GET /api/v1/motshelo/accounts/:id/contributions
exports.listContributions = asyncHandler(async (req, res) => {
    const { year } = req.query;
    const filter = { account: req.params.id };
    if (year) filter.year = Number(year);
    const contributions = await MonthlyContribution.find(filter).sort({ year: 1, month: 1 });
    res.json({ status: true, data: contributions });
});
