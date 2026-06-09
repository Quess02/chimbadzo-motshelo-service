'use strict';
const mongoose = require('mongoose');

const MonthlyContributionSchema = new mongoose.Schema({
    account:     { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true },
    year:        { type: Number, required: true },
    month:       { type: Number, required: true, min: 1, max: 12 },  // 1=Jan
    amountDue:   { type: Number, required: true },  // usually group.monthlyContribution
    amountPaid:  { type: Number, default: 0 },
    paidAt:      { type: Date },
    status:      { type: String, enum: ['pending', 'paid', 'missed'], default: 'pending' },
    penalty:     { type: Number, default: 0 },      // calculated when marked missed
    penaltyPaid: { type: Number, default: 0 },
    notes:       { type: String },
}, { timestamps: true });

MonthlyContributionSchema.index({ account: 1, year: 1, month: 1 }, { unique: true });

module.exports = mongoose.model('MonthlyContribution', MonthlyContributionSchema);
