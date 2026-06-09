'use strict';
const asyncHandler   = require('../utils/asyncHandler');
const Loan           = require('../model/Loan');
const LoanRepayment  = require('../model/LoanRepayment');
const Account        = require('../model/Account');
const Outsider       = require('../model/Outsider');
const Group          = require('../model/Group');
const { monthlyInterestDue } = require('../utils/motshelo.math');

// ── Helpers ───────────────────────────────────────────────────────────────────

async function getGroupRate(group, borrowerType, outsider) {
    if (borrowerType === 'outsider' && outsider?.customRate != null) return outsider.customRate;
    if (borrowerType === 'outsider') return group?.outsiderLoanRate ?? 10;
    return group?.contributorLoanRate ?? 10;
}

// ── Loans ─────────────────────────────────────────────────────────────────────

// GET /api/v1/motshelo/loans
exports.list = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, status, borrowerType, contributor } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (borrowerType) filter.borrowerType = borrowerType;
    if (contributor) filter.attributedContributor = contributor;

    const total = await Loan.countDocuments(filter);
    const loans = await Loan.find(filter)
        .populate('account', 'accountNumber alias')
        .populate('outsider', 'fullName cellNumber')
        .populate('attributedContributor', 'fullName')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(Number(limit));

    res.json({ status: true, data: loans, total, page: Number(page), limit: Number(limit) });
});

// GET /api/v1/motshelo/loans/:id
exports.get = asyncHandler(async (req, res) => {
    const loan = await Loan.findById(req.params.id)
        .populate('account', 'accountNumber alias contributor')
        .populate('outsider', 'fullName cellNumber linkedContributor')
        .populate('attributedContributor', 'fullName cellNumber');
    if (!loan) return res.status(404).json({ status: false, message: 'Loan not found' });

    const repayments = await LoanRepayment.find({ loan: loan._id }).sort({ repaidAt: 1 });
    res.json({ status: true, data: { loan, repayments } });
});

// POST /api/v1/motshelo/loans — create a new loan
exports.create = asyncHandler(async (req, res) => {
    const { borrowerType, accountId, outsiderId, principal, disbursedAt, notes } = req.body;

    if (!borrowerType || !principal) {
        return res.status(400).json({ status: false, message: 'borrowerType and principal are required' });
    }
    if (principal < 500) {
        return res.status(400).json({ status: false, message: 'Minimum loan amount is 500' });
    }

    const group = await Group.findOne({ isActive: true });
    let attributedContributor;

    if (borrowerType === 'account') {
        const account = await Account.findById(accountId).populate('contributor');
        if (!account) return res.status(404).json({ status: false, message: 'Account not found' });
        if (account.status !== 'active') return res.status(400).json({ status: false, message: 'Account is not active' });
        attributedContributor = account.contributor._id;
        const monthlyRate = await getGroupRate(group, 'account', null);
        const loan = await Loan.create({
            borrowerType: 'account',
            account: account._id,
            attributedContributor,
            principal,
            monthlyRate,
            disbursedAt: disbursedAt || new Date(),
            notes,
        });
        return res.status(201).json({ status: true, data: loan });
    }

    if (borrowerType === 'outsider') {
        const outsider = await Outsider.findById(outsiderId);
        if (!outsider) return res.status(404).json({ status: false, message: 'Outsider not found' });
        if (!outsider.isActive) return res.status(400).json({ status: false, message: 'Outsider is inactive' });
        attributedContributor = outsider.linkedContributor;
        const monthlyRate = await getGroupRate(group, 'outsider', outsider);
        const loan = await Loan.create({
            borrowerType: 'outsider',
            outsider: outsider._id,
            attributedContributor,
            principal,
            monthlyRate,
            disbursedAt: disbursedAt || new Date(),
            notes,
        });
        return res.status(201).json({ status: true, data: loan });
    }

    res.status(400).json({ status: false, message: 'borrowerType must be account or outsider' });
});

// ── Repayments ────────────────────────────────────────────────────────────────

// GET /api/v1/motshelo/loans/:id/repayments
exports.listRepayments = asyncHandler(async (req, res) => {
    const repayments = await LoanRepayment.find({ loan: req.params.id }).sort({ repaidAt: 1 });
    res.json({ status: true, data: repayments });
});

// POST /api/v1/motshelo/loans/:id/repayments — record a repayment
exports.addRepayment = asyncHandler(async (req, res) => {
    const loan = await Loan.findById(req.params.id);
    if (!loan) return res.status(404).json({ status: false, message: 'Loan not found' });
    if (loan.status === 'settled') return res.status(400).json({ status: false, message: 'Loan already settled' });

    const { amount, repaidAt, notes } = req.body;
    if (!amount || amount <= 0) return res.status(400).json({ status: false, message: 'amount must be positive' });

    // Compute interest due on outstanding balance for this payment
    const interest     = monthlyInterestDue(loan.balanceOutstanding, loan.monthlyRate);
    const interestPart = Math.min(amount, interest);
    const principalPart = Math.max(0, amount - interestPart);

    const repayment = await LoanRepayment.create({
        loan: loan._id,
        amount,
        principalPart,
        interestPart,
        repaidAt: repaidAt ? new Date(repaidAt) : new Date(),
        notes,
    });

    // Update loan balances
    loan.balanceOutstanding = Math.max(0, loan.balanceOutstanding - principalPart);
    loan.totalRepaid        += amount;
    loan.totalInterestPaid  += interestPart;
    if (loan.balanceOutstanding === 0) loan.status = 'settled';
    await loan.save();

    res.status(201).json({ status: true, data: { repayment, loan } });
});

// PUT /api/v1/motshelo/loans/:id — update status / notes
exports.update = asyncHandler(async (req, res) => {
    const allowed = ['status', 'notes', 'maturityDate'];
    const updates = {};
    for (const k of allowed) if (req.body[k] !== undefined) updates[k] = req.body[k];
    const loan = await Loan.findByIdAndUpdate(req.params.id, updates, { new: true });
    if (!loan) return res.status(404).json({ status: false, message: 'Loan not found' });
    res.json({ status: true, data: loan });
});
