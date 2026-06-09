'use strict';
const mongoose = require('mongoose');

const LoanRepaymentSchema = new mongoose.Schema({
    loan:          { type: mongoose.Schema.Types.ObjectId, ref: 'Loan', required: true },
    amount:        { type: Number, required: true },
    principalPart: { type: Number, required: true },
    interestPart:  { type: Number, required: true },
    repaidAt:      { type: Date, default: Date.now },
    receiptNumber: { type: String },
    notes:         { type: String },
}, { timestamps: true });

LoanRepaymentSchema.pre('save', async function (next) {
    if (!this.receiptNumber) {
        const count = await mongoose.model('LoanRepayment').countDocuments();
        const d = new Date(this.repaidAt || Date.now());
        const ym = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
        this.receiptNumber = `RCP-${ym}-${String(count + 1).padStart(4, '0')}`;
    }
    next();
});

module.exports = mongoose.model('LoanRepayment', LoanRepaymentSchema);
