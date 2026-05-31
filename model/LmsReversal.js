'use strict'
const mongoose = require('mongoose')
const mongoosePaginate = require('mongoose-paginate-v2')

/**
 * Audit trail for reversed transactions.
 * A reversal undoes a repayment — it adds the amount back to the loan's
 * balanceDue and records why, creating a transparent paper trail.
 */
const lmsReversalSchema = new mongoose.Schema(
    {
        reversalId: { type: String, unique: true },

        // ── What was reversed ─────────────────────────────────────────────────
        type:           { type: String, enum: ['repayment', 'fund', 'loan'], required: true },
        originalId:     { type: String, required: true },   // repaymentId / fundId / loanId
        loanId:         { type: String, index: true },      // populated for repayment/loan reversals
        loaneeId:       { type: String },
        borrowerName:   { type: String },

        // ── Amounts ───────────────────────────────────────────────────────────
        amount:                { type: Number, required: true },   // amount reversed
        loanBalanceBefore:     { type: Number },   // loan balance before reversal (repayment only)
        loanBalanceAfter:      { type: Number },   // loan balance after reversal  (repayment only)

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
lmsReversalSchema.plugin(mongoosePaginate)

lmsReversalSchema.pre('save', function (next) {
    if (!this.reversalId) {
        this.reversalId = 'REV' + String(this._id).slice(-7).toUpperCase()
    }
    next()
})

module.exports = mongoose.model('LmsReversal', lmsReversalSchema)
