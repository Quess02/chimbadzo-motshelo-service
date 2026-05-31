const mongoose = require('mongoose')
const mongoosePaginate = require('mongoose-paginate-v2')

/**
 * Community lending loan — 30% flat interest on issue,
 * +30% on remaining balance every additional 30-day cycle.
 */
const lmsLoanSchema = new mongoose.Schema(
    {
        loanId: { type: String, unique: true },
        loaneeId: { type: String, required: true, index: true },
        borrowerName: { type: String, required: true },
        investorId: { type: String },
        investorName: { type: String },

        // ── Consultant / contact person ────────────────────────────────────────
        consultantId:      { type: String, default: null },
        consultantName:    { type: String, default: null },
        commissionEnabled: { type: Boolean, default: false },
        commissionModel:   { type: String, enum: ['immediate', 'after_repayment', 'partial'], default: 'after_repayment' },

        issueDate: { type: Date, required: true, default: Date.now },
        dueDate: { type: Date }, // issueDate + cycleDays
        principal: { type: Number, required: true, min: 1 },
        interestRate: { type: Number, default: 0.3 }, // sourced from LmsConfig at creation
        cycleDays:    { type: Number, default: 30 },  // sourced from LmsConfig at creation
        interestAccrued: { type: Number, default: 0 },
        totalRepaid: { type: Number, default: 0 },
        balanceDue: { type: Number, default: 0 },
        daysOut: { type: Number, default: 0 },
        cycles: { type: Number, default: 1 },
        status: { type: String, enum: ['Active', 'Overdue', 'Paid Off'], default: 'Active' },
        notes: { type: String },

        // ── Void (loan issued by mistake) ─────────────────────────────────────
        voided:     { type: Boolean, default: false },
        voidedAt:   { type: Date },
        voidReason: { type: String },
    },
    { timestamps: true }
)

lmsLoanSchema.index({ createdAt: -1 })
lmsLoanSchema.index({ status: 1 })
lmsLoanSchema.plugin(mongoosePaginate)

lmsLoanSchema.pre('save', async function (next) {
    if (!this.loanId) {
        const now = new Date()
        const dateStr = now.getFullYear().toString()
            + String(now.getMonth() + 1).padStart(2, '0')
            + String(now.getDate()).padStart(2, '0')
        const prefix = `L-${dateStr}-`
        const count = await mongoose.model('LmsLoan').countDocuments({ loanId: new RegExp(`^${prefix}`) })
        this.loanId = `${prefix}${String(count + 1).padStart(3, '0')}`
    }
    if (!this.dueDate) {
        const due = new Date(this.issueDate)
        due.setDate(due.getDate() + (this.cycleDays || 30))
        this.dueDate = due
    }
    if (this.isNew) {
        this.interestAccrued = parseFloat((this.principal * this.interestRate).toFixed(2))
        this.balanceDue = parseFloat((this.principal + this.interestAccrued - this.totalRepaid).toFixed(2))
    }
    next()
})

module.exports = mongoose.model('LmsLoan', lmsLoanSchema)
