'use strict';
const mongoose = require('mongoose');

const LoanSchema = new mongoose.Schema({
    loanNumber:           { type: String, unique: true },
    borrowerType:         { type: String, enum: ['account', 'outsider'], required: true },
    account:              { type: mongoose.Schema.Types.ObjectId, ref: 'Account', default: null },
    outsider:             { type: mongoose.Schema.Types.ObjectId, ref: 'Outsider', default: null },
    attributedContributor:{ type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
    principal:            { type: Number, required: true, min: 500 },
    monthlyRate:          { type: Number, required: true },  // e.g. 10 (%)
    disbursedAt:          { type: Date, default: Date.now },
    status:               { type: String, enum: ['active', 'settled', 'written_off'], default: 'active' },
    balanceOutstanding:   { type: Number },   // tracks remaining principal
    totalRepaid:          { type: Number, default: 0 },
    totalInterestPaid:    { type: Number, default: 0 },
    notes:                { type: String },
}, { timestamps: true });

LoanSchema.pre('save', async function (next) {
    if (!this.loanNumber) {
        const count = await mongoose.model('Loan').countDocuments();
        const d = new Date(this.disbursedAt || Date.now());
        const ym = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
        this.loanNumber = `L-${ym}-${String(count + 1).padStart(3, '0')}`;
    }
    if (this.balanceOutstanding === undefined || this.balanceOutstanding === null) {
        this.balanceOutstanding = this.principal;
    }
    next();
});

module.exports = mongoose.model('Loan', LoanSchema);
