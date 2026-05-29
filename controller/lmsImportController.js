const Investor    = require('../model/Investor')
const LmsLoanee   = require('../model/LmsLoanee')
const LmsLoan     = require('../model/LmsLoan')
const IncomingFund = require('../model/IncomingFund')
const LmsRepayment = require('../model/LmsRepayment')

const ok   = (res, data, status = 200) => res.status(status).json({ status: true, data })
const fail = (res, message, status = 400) => res.status(status).json({ status: false, message })

// ─── Generic upsert helper ─────────────────────────────────────────────────
// If row has a non-empty idField value → find by that ID
//   found  → update with $set (returns updated count)
//   missing → create new (pre-save hook skips ID gen since field is set)
// If row has no idField → create new (pre-save hook assigns ID)

async function upsertCollection(Model, rows, idField) {
    let created = 0
    let updated = 0
    const errors = []

    for (const raw of rows) {
        try {
            // Strip undefined / empty-string values so Mongoose validators don't reject them
            const row = Object.fromEntries(
                Object.entries(raw).filter(([, v]) => v !== undefined && v !== '')
            )

            const id = row[idField]
            if (id) {
                const existing = await Model.findOne({ [idField]: id })
                if (existing) {
                    await Model.findOneAndUpdate(
                        { [idField]: id },
                        { $set: row },
                        { runValidators: false, new: false }
                    )
                    updated++
                } else {
                    await Model.create(row)
                    created++
                }
            } else {
                await Model.create(row)
                created++
            }
        } catch (e) {
            const label = raw[idField] || JSON.stringify(raw).slice(0, 60)
            errors.push({ row: label, error: e.message })
        }
    }

    return { created, updated, errors }
}

// ─── POST /api/v1/lms/import ───────────────────────────────────────────────
async function importLmsData(req, res) {
    try {
        const {
            investors  = [],
            loanees    = [],
            funds      = [],
            loans      = [],
            repayments = [],
        } = req.body

        const [invRes, lnRes, fnRes, loRes, rpRes] = await Promise.all([
            upsertCollection(Investor,     investors,  'investorId'),
            upsertCollection(LmsLoanee,   loanees,    'loaneeId'),
            upsertCollection(IncomingFund, funds,      'fundId'),
            upsertCollection(LmsLoan,     loans,      'loanId'),
            upsertCollection(LmsRepayment, repayments, 'repaymentId'),
        ])

        const totalErrors =
            invRes.errors.length + lnRes.errors.length + fnRes.errors.length +
            loRes.errors.length  + rpRes.errors.length

        ok(res, {
            investors:  invRes,
            loanees:    lnRes,
            funds:      fnRes,
            loans:      loRes,
            repayments: rpRes,
            totalErrors,
        })
    } catch (e) {
        fail(res, e.message, 500)
    }
}

module.exports = { importLmsData }
