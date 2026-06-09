'use strict';
const mongoose = require('mongoose');

const YearSettlementSchema = new mongoose.Schema({
    account:              { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true },
    year:                 { type: Number, required: true },
    monthsContributed:    { type: Number },  // how many months they paid
    totalContributed:     { type: Number },  // actual cash paid in (excl. penalties)
    totalPenaltiesPaid:   { type: Number, default: 0 },
    interestPool:         { type: Number },  // total interest collected from all loans that year
    activeAccountsCount:  { type: Number },  // accounts sharing interest
    interestShare:        { type: Number },  // interestPool / activeAccountsCount
    outstandingLoanBalance: { type: Number, default: 0 },
    payout:               { type: Number },  // totalContributed + interestShare - outstandingLoanBalance
    walkawayMethod:       { type: String, enum: ['prorated', 'forfeit'] },
    isWalkaway:           { type: Boolean, default: false },
    settledAt:            { type: Date },
    status:               { type: String, enum: ['preview', 'settled'], default: 'preview' },
    notes:                { type: String },
}, { timestamps: true });

YearSettlementSchema.index({ account: 1, year: 1 }, { unique: true });

module.exports = mongoose.model('YearSettlement', YearSettlementSchema);
