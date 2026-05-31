'use strict'
const mongoose = require('mongoose')
const mongoosePaginate = require('mongoose-paginate-v2')

const consultantSchema = new mongoose.Schema(
    {
        consultantId: { type: String, unique: true },

        // ── Identity (same fields as Investor) ─────────────────────────────────
        fullName:   { type: String, required: true, trim: true },
        idNumber:   { type: String, trim: true },
        cellNumber: { type: String, trim: true },
        email:      { type: String, lowercase: true, trim: true },
        dateJoined: { type: Date, default: Date.now },
        status:     { type: String, enum: ['Active', 'Inactive'], default: 'Active' },

        // ── Commission preferences ─────────────────────────────────────────────
        // Per-consultant default; can be overridden per loan.
        defaultCommissionModel: {
            type: String,
            enum: ['immediate', 'after_repayment', 'partial'],
            default: 'after_repayment',
        },

        // ── Investor link (optional: when the consultant is also an investor) ──
        linkedInvestorId: { type: String, default: null },
    },
    { timestamps: true }
)

consultantSchema.index({ createdAt: -1 })
consultantSchema.plugin(mongoosePaginate)

consultantSchema.pre('save', async function (next) {
    if (!this.consultantId) {
        const now = new Date()
        const dateStr =
            now.getFullYear().toString() +
            String(now.getMonth() + 1).padStart(2, '0') +
            String(now.getDate()).padStart(2, '0')
        const prefix = `CON-${dateStr}-`
        const count = await mongoose.model('Consultant').countDocuments({
            consultantId: new RegExp(`^${prefix}`),
        })
        this.consultantId = `${prefix}${String(count + 1).padStart(3, '0')}`
    }
    next()
})

module.exports = mongoose.model('Consultant', consultantSchema)
