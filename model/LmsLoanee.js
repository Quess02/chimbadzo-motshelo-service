const mongoose = require('mongoose')
const mongoosePaginate = require('mongoose-paginate-v2')

const lmsLoaneeSchema = new mongoose.Schema(
    {
        loaneeId: { type: String, unique: true },
        fullName: { type: String, required: true, trim: true },
        idNumber: { type: String, trim: true },
        cellNumber: { type: String, trim: true },
        email: { type: String, lowercase: true, trim: true },
        dateOfBirth: { type: Date },
        status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
    },
    { timestamps: true }
)

lmsLoaneeSchema.index({ createdAt: -1 })
lmsLoaneeSchema.plugin(mongoosePaginate)

lmsLoaneeSchema.pre('save', async function (next) {
    if (!this.loaneeId) {
        const now = new Date()
        const dateStr = now.getFullYear().toString()
            + String(now.getMonth() + 1).padStart(2, '0')
            + String(now.getDate()).padStart(2, '0')
        const prefix = `LN-${dateStr}-`
        const count = await mongoose.model('LmsLoanee').countDocuments({ loaneeId: new RegExp(`^${prefix}`) })
        this.loaneeId = `${prefix}${String(count + 1).padStart(3, '0')}`
    }
    next()
})

module.exports = mongoose.model('LmsLoanee', lmsLoaneeSchema)
