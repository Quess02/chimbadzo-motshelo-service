'use strict'
const mongoose = require('mongoose')
const mongoosePaginate = require('mongoose-paginate-v2')

const payoutSchema = new mongoose.Schema({
    date:        { type: Date, default: Date.now },
    amount:      { type: Number, required: true },
    trigger:     { type: String, enum: ['immediate', 'repayment', 'full_repayment', 'manual'] },
    repaymentId: { type: String },   // populated for 'repayment' triggers
}, { _id: false })

const commissionSchema = new mongoose.Schema(
    {
        commissionId: { type: String, unique: true },

        // ── Linked entities ───────────────────────────────────────────────────
        consultantId:   { type: String, required: true, index: true },
        consultantName: { type: String },
        loanId:         { type: String, required: true, index: true },
        loaneeId:       { type: String },
        borrowerName:   { type: String },

        // ── Commission terms (frozen at loan creation) ─────────────────────────
        principal:        { type: Number, required: true },
        commissionRate:   { type: Number, required: true },   // e.g. 0.10
        totalCommission:  { type: Number, required: true },   // principal * rate
        model: {
            type: String,
            enum: ['immediate', 'after_repayment', 'partial'],
            required: true,
        },

        // ── Payout tracking ────────────────────────────────────────────────────
        paidAmount: { type: Number, default: 0 },
        status: {
            type: String,
            enum: ['pending', 'partial', 'paid', 'forfeited'],
            default: 'pending',
        },
        payouts: { type: [payoutSchema], default: [] },

        // ── Risk attribution ───────────────────────────────────────────────────
        forfeitedAt:     { type: Date },
        forfeitedReason: { type: String },
    },
    { timestamps: true }
)

commissionSchema.index({ createdAt: -1 })
commissionSchema.index({ status: 1 })
commissionSchema.plugin(mongoosePaginate)

commissionSchema.pre('save', async function (next) {
    if (!this.commissionId) {
        this.commissionId = 'CM' + String(this._id).slice(-8).toUpperCase()
    }
    next()
})

module.exports = mongoose.model('Commission', commissionSchema)
