const mongoose = require('mongoose')
const mongoosePaginate = require('mongoose-paginate-v2')

const incomingFundSchema = new mongoose.Schema(
    {
        fundId: { type: String, unique: true },
        date: { type: Date, required: true, default: Date.now },
        description: { type: String, required: true, trim: true },
        amount: { type: Number, required: true, min: 0.01 },
        reference: { type: String, trim: true },
        notes: { type: String, trim: true },
        investorId: { type: String, required: true },
        investorName: { type: String, required: true },

        // ── Reversal ──────────────────────────────────────────────────────────
        reversed:   { type: Boolean, default: false },
        reversalId: { type: String, default: null },
    },
    { timestamps: true }
)

incomingFundSchema.index({ createdAt: -1 })
incomingFundSchema.plugin(mongoosePaginate)

incomingFundSchema.pre('save', async function (next) {
    if (!this.fundId) {
        const now = new Date()
        const dateStr = now.getFullYear().toString()
            + String(now.getMonth() + 1).padStart(2, '0')
            + String(now.getDate()).padStart(2, '0')
        const prefix = `IF-${dateStr}-`
        const count = await mongoose.model('IncomingFund').countDocuments({ fundId: new RegExp(`^${prefix}`) })
        this.fundId = `${prefix}${String(count + 1).padStart(3, '0')}`
    }
    next()
})

module.exports = mongoose.model('IncomingFund', incomingFundSchema)
