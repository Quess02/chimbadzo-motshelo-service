'use strict'
const Consultant = require('../model/Consultant')
const Commission = require('../model/Commission')
const LmsLoan    = require('../model/LmsLoan')

const ok   = (res, data, status = 200) => res.status(status).json({ status: true, data })
const fail = (res, message, status = 400) => res.status(status).json({ status: false, message })

// ─── CRUD ──────────────────────────────────────────────────────────────────

async function getConsultants(req, res) {
    try {
        const { page = 1, limit = 20, search = '' } = req.query
        const filter = search
            ? { $or: [
                { fullName:     { $regex: search, $options: 'i' } },
                { consultantId: { $regex: search, $options: 'i' } },
                { cellNumber:   { $regex: search, $options: 'i' } },
                { email:        { $regex: search, $options: 'i' } },
            ] }
            : {}
        const result = await Consultant.paginate(filter, {
            page: Number(page),
            limit: Number(limit),
            sort: { createdAt: -1 },
        })
        ok(res, result)
    } catch (e) { fail(res, e.message, 500) }
}

async function createConsultant(req, res) {
    try {
        const { fullName, idNumber, cellNumber, email, dateJoined, defaultCommissionModel, linkedInvestorId } = req.body
        if (!fullName) return fail(res, 'fullName is required')
        const c = await Consultant.create({
            fullName, idNumber, cellNumber, email, dateJoined,
            // Never null — fall back to schema default (after_repayment)
            defaultCommissionModel: defaultCommissionModel || undefined,
            linkedInvestorId,
        })
        ok(res, c, 201)
    } catch (e) {
        if (e.code === 11000) return fail(res, 'Consultant already exists', 409)
        fail(res, e.message, 500)
    }
}

async function getConsultant(req, res) {
    try {
        const c = await Consultant.findById(req.params.id)
            ?? await Consultant.findOne({ consultantId: req.params.id })
        if (!c) return fail(res, 'Consultant not found', 404)
        ok(res, c)
    } catch (e) { fail(res, e.message, 500) }
}

async function updateConsultant(req, res) {
    try {
        const allowed = ['fullName', 'idNumber', 'cellNumber', 'email', 'dateJoined', 'status', 'defaultCommissionModel', 'linkedInvestorId']
        const update = {}
        allowed.forEach((k) => {
            if (req.body[k] !== undefined) {
                // Never allow null for defaultCommissionModel
                if (k === 'defaultCommissionModel') {
                    update[k] = req.body[k] || 'after_repayment'
                } else {
                    update[k] = req.body[k]
                }
            }
        })

        const c = await Consultant.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true })
            ?? await Consultant.findOneAndUpdate({ consultantId: req.params.id }, update, { new: true, runValidators: true })
        if (!c) return fail(res, 'Consultant not found', 404)
        ok(res, c)
    } catch (e) { fail(res, e.message, 500) }
}

async function deleteConsultant(req, res) {
    try {
        const c = await Consultant.findByIdAndDelete(req.params.id)
            ?? await Consultant.findOneAndDelete({ consultantId: req.params.id })
        if (!c) return fail(res, 'Consultant not found', 404)
        ok(res, { deleted: true })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── COMMISSIONS ───────────────────────────────────────────────────────────

async function getCommissions(req, res) {
    try {
        const { page = 1, limit = 20, consultantId, loanId, status, search = '' } = req.query
        const filter = {}
        if (consultantId) filter.consultantId = consultantId
        if (loanId)       filter.loanId       = loanId
        if (status && status !== 'all') filter.status = status
        if (search) {
            filter.$or = [
                { consultantName: { $regex: search, $options: 'i' } },
                { borrowerName:   { $regex: search, $options: 'i' } },
                { loanId:         { $regex: search, $options: 'i' } },
                { commissionId:   { $regex: search, $options: 'i' } },
            ]
        }
        const result = await Commission.paginate(filter, {
            page: Number(page),
            limit: Number(limit),
            sort: { createdAt: -1 },
        })
        ok(res, result)
    } catch (e) { fail(res, e.message, 500) }
}

async function getCommission(req, res) {
    try {
        const c = await Commission.findOne({ commissionId: req.params.id })
            ?? await Commission.findById(req.params.id)
        if (!c) return fail(res, 'Commission not found', 404)
        ok(res, c)
    } catch (e) { fail(res, e.message, 500) }
}

/**
 * Forfeit a commission — risk attribution: consultant loses remaining unpaid amount.
 * Body: { reason? }
 */
async function forfeitCommission(req, res) {
    try {
        const c = await Commission.findOne({ commissionId: req.params.id })
            ?? await Commission.findById(req.params.id)
        if (!c) return fail(res, 'Commission not found', 404)
        if (c.status === 'paid') return fail(res, 'Commission is already fully paid — cannot forfeit')
        if (c.status === 'forfeited') return fail(res, 'Already forfeited')

        c.status = 'forfeited'
        c.forfeitedAt = new Date()
        c.forfeitedReason = req.body.reason || 'Loan default / risk attribution'
        await c.save()
        ok(res, c)
    } catch (e) { fail(res, e.message, 500) }
}

/**
 * Manual payout — admin records a manual commission payment.
 * Body: { amount }
 */
async function manualPayout(req, res) {
    try {
        const c = await Commission.findOne({ commissionId: req.params.id })
            ?? await Commission.findById(req.params.id)
        if (!c) return fail(res, 'Commission not found', 404)
        if (c.status === 'forfeited') return fail(res, 'Commission has been forfeited')
        if (c.status === 'paid') return fail(res, 'Commission is already fully paid')

        const amount = parseFloat(req.body.amount)
        if (!amount || amount <= 0) return fail(res, 'Amount must be greater than zero')
        const remaining = parseFloat((c.totalCommission - c.paidAmount).toFixed(2))
        if (amount > remaining) return fail(res, `Amount exceeds remaining commission (${remaining.toFixed(2)})`)

        c.paidAmount = parseFloat((c.paidAmount + amount).toFixed(2))
        c.payouts.push({ date: new Date(), amount, trigger: 'manual' })
        c.status = c.paidAmount >= c.totalCommission ? 'paid' : 'partial'
        await c.save()
        ok(res, c)
    } catch (e) { fail(res, e.message, 500) }
}

// ─── Dashboard summary for a consultant ────────────────────────────────────

async function getConsultantSummary(req, res) {
    try {
        const c = await Consultant.findById(req.params.id)
            ?? await Consultant.findOne({ consultantId: req.params.id })
        if (!c) return fail(res, 'Consultant not found', 404)

        // Fetch commissions + loans in parallel
        const [commissions, loans] = await Promise.all([
            Commission.find({ consultantId: c.consultantId }).sort({ createdAt: -1 }),
            LmsLoan.find({ consultantId: c.consultantId }).sort({ createdAt: -1 }),
        ])

        const total     = commissions.reduce((s, x) => s + x.totalCommission, 0)
        const paid      = commissions.reduce((s, x) => s + x.paidAmount, 0)
        const pending   = commissions.filter((x) => x.status === 'pending').length
        const forfeited = commissions
            .filter((x) => x.status === 'forfeited')
            .reduce((s, x) => s + (x.totalCommission - x.paidAmount), 0)

        // Loan-level stats
        const totalPrincipal   = loans.reduce((s, l) => s + l.principal, 0)
        const activeLoanCount  = loans.filter((l) => l.status !== 'Paid Off').length
        const paidOffCount     = loans.filter((l) => l.status === 'Paid Off').length
        const overdueLoanCount = loans.filter((l) => l.status === 'Overdue').length

        ok(res, {
            consultant: c,
            // Commission summary
            totalCommissionEarned: parseFloat(total.toFixed(2)),
            totalPaid:             parseFloat(paid.toFixed(2)),
            totalPending:          parseFloat((total - paid).toFixed(2)),
            totalForfeited:        parseFloat(forfeited.toFixed(2)),
            pendingCount:          pending,
            activeLoans:           commissions.filter((x) => x.status !== 'paid' && x.status !== 'forfeited').length,
            commissions,
            // Loan portfolio
            loanPortfolio: {
                totalLoans:       loans.length,
                totalPrincipal:   parseFloat(totalPrincipal.toFixed(2)),
                activeLoanCount,
                paidOffCount,
                overdueLoanCount,
                loans,
            },
        })
    } catch (e) { fail(res, e.message, 500) }
}

module.exports = {
    getConsultants, createConsultant, getConsultant, updateConsultant, deleteConsultant,
    getCommissions, getCommission, forfeitCommission, manualPayout, getConsultantSummary,
}
