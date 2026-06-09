'use strict';
const mongoose = require('mongoose');

const GroupSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    monthlyContribution: { type: Number, default: 300 },
    contributorLoanRate: { type: Number, default: 10 },    // % flat per month
    outsiderLoanRate:    { type: Number, default: 10 },    // % flat per month (configurable per outsider too)
    penaltyRate:         { type: Number, default: 30 },    // % of monthly contribution for missed payments
    minInterestPerAccount: { type: Number, default: 500 }, // soft warning threshold
    yearEndMonth:        { type: Number, default: 12, min: 1, max: 12 }, // 11=Nov, 12=Dec
    walkawayMethod:      { type: String, enum: ['prorated', 'forfeit'], default: 'prorated' },
    currency:            { type: String, default: 'BWP' },
    isActive:            { type: Boolean, default: true },
}, { timestamps: true });

module.exports = mongoose.model('Group', GroupSchema);
