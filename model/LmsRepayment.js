const mongoose = require('mongoose')
const mongoosePaginate = require('mongoose-paginate-v2')

const lmsRepaymentSchema = new mongoose.Schema(
    {
        repaymentId: { type: String, unique: true },
        loanId: { type: String, required: true, index: true },
        loaneeId: { type: String },
        borrowerName: { type: String },
        paymentDate: { type: Date, required: true, default: Date.now },
        amount: { type: Number, required: true, min: 0.01 },
        balanceBefore: { type: Number },
        balanceAfter: { type: Number },
        notes:      { type: String },
        receiptKey: { type: String },   // R2 object key for the payment receipt PDF

        // ── Reversal ──────────────────────────────────────────────────────────
        reversed:   { type: Boolean, default: false },
        reversalId: { type: String, default: null },   // points to LmsReversal doc
    },
    { timestamps: true }
)

lmsRepaymentSchema.index({ createdAt: -1 })
lmsRepaymentSchema.index({ loanId: 1 })
lmsRepaymentSchema.plugin(mongoosePaginate)

lmsRepaymentSchema.pre('save', function (next) {
    if (!this.repaymentId) {
        this.repaymentId = 'R' + String(this._id).slice(-6).toUpperCase()
    }
    next()
})

module.exports = mongoose.model('LmsRepayment', lmsRepaymentSchema)
