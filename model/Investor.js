const mongoose = require('mongoose')
const mongoosePaginate = require('mongoose-paginate-v2')

const investorSchema = new mongoose.Schema(
    {
        investorId: { type: String, unique: true },
        fullName: { type: String, required: true, trim: true },
        idNumber: { type: String, trim: true },
        cellNumber: { type: String, trim: true },
        email: { type: String, lowercase: true, trim: true },
        dateJoined: { type: Date, default: Date.now },
        status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
        userId: { type: String }, // links to Auth Service user

        // ── Consultant flag ───────────────────────────────────────────────────
        // When true, this investor can also act as a consultant on loans.
        // Commission is off by default even when they are set as contact person.
        isConsultant:      { type: Boolean, default: false },
        linkedConsultantId: { type: String, default: null }, // FK to Consultant collection
    },
    { timestamps: true }
)

investorSchema.index({ createdAt: -1 })
investorSchema.plugin(mongoosePaginate)

investorSchema.pre('save', async function (next) {
    if (!this.investorId) {
        const now = new Date()
        const dateStr = now.getFullYear().toString()
            + String(now.getMonth() + 1).padStart(2, '0')
            + String(now.getDate()).padStart(2, '0')
        const prefix = `INV-${dateStr}-`
        const count = await mongoose.model('Investor').countDocuments({ investorId: new RegExp(`^${prefix}`) })
        this.investorId = `${prefix}${String(count + 1).padStart(3, '0')}`
    }
    next()
})

module.exports = mongoose.model('Investor', investorSchema)
