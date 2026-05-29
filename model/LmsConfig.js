'use strict'
const mongoose = require('mongoose')

/**
 * Singleton document — there is always exactly one config record.
 * Use LmsConfig.getConfig() everywhere (never findOne + create separately).
 */
const lmsConfigSchema = new mongoose.Schema(
    {
        // ── Interest ─────────────────────────────────────────────────────────
        interestRate: { type: Number, default: 0.30, min: 0, max: 10 },
        cycleDays:    { type: Number, default: 30,   min: 1 },
        overdueGraceDays: { type: Number, default: 0, min: 0 }, // days after cycleDays before marking Overdue

        // ── Commission ────────────────────────────────────────────────────────
        commissionRate:         { type: Number, default: 0.10, min: 0, max: 1 },
        defaultCommissionModel: {
            type: String,
            enum: ['immediate', 'after_repayment', 'partial'],
            default: 'immediate',
        },

        // ── Misc ──────────────────────────────────────────────────────────────
        currency: { type: String, default: 'BWP' },
    },
    { timestamps: true }
)

// ── Singleton helper ──────────────────────────────────────────────────────────
lmsConfigSchema.statics.getConfig = async function () {
    let cfg = await this.findOne()
    if (!cfg) cfg = await this.create({})
    return cfg
}

module.exports = mongoose.model('LmsConfig', lmsConfigSchema)
