'use strict';
const mongoose = require('mongoose');

const CycleSchema = new mongoose.Schema({
    cycleNumber: { type: String, unique: true },  // "2026-06"
    year:        { type: Number, required: true },
    month:       { type: Number, required: true, min: 1, max: 12 },
    status:      { type: String, enum: ['open', 'closed'], default: 'open' },
    openedAt:    { type: Date, default: Date.now },
    closedAt:    { type: Date },
    notes:       { type: String },
}, { timestamps: true });

CycleSchema.index({ year: 1, month: 1 }, { unique: true });

CycleSchema.pre('save', function (next) {
    if (!this.cycleNumber) {
        this.cycleNumber = `${this.year}-${String(this.month).padStart(2, '0')}`;
    }
    next();
});

module.exports = mongoose.model('Cycle', CycleSchema);
