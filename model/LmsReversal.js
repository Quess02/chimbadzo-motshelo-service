'use strict'
const mongoose = require('mongoose')

/**
 * Audit trail for reversed transactions.
 * A reversal undoes a repayment — it adds the amount back to the loan's
 * balanceDue and records why, creating a transparent paper trail.
 */
const lmsReversalSchema = new mongoose.Schema(
    {
        reversalId: { type: String, unique: true },

        // ── What was reversed ─────────────────────────────────────────────────
        type:           { type: String, enum: ['repayment'], required: true },
        originalId:     { type: String, required: true },   // repaymentId
        loanId:         { type: String, required: true, index: true },
        loaneeId:       { type: String },
        borrowerName:   { type: String },

        // ── Amounts ───────────────────────────────────────────────────────────
        amount:                { type: Number, required: true },   // amount reversed
        loanBalanceBefore:     { type: Number, required: true },   // loan balance before reversal
        loanBalanceAfter:      { type: Number, required: true },   // loan balance after reversal

        // ── Why ───────────────────────────────────────────────────────────────
        reason:        { type: String, required: true, trim: true },
        reversedBy:    { type: String },   // user id / name who actioned it

        // ── Snapshot of the original record (for audit) ───────────────────────
        originalRecord: { type: mongoose.Schema.Types.Mixed },
    },
    { timestamps: true }
)

lmsReversalSchema.index({ createdAt: -1 })
lmsReversalSchema.index({ loanId: 1 })

lmsReversalSchema.pre('save', function (next) {
    if (!this.reversalId) {
        this.reversalId = 'REV' + String(this._id).slice(-7).toUpperCase()
    }
    next()
})

module.exports = mongoose.model('LmsReversal', lmsReversalSchema)
