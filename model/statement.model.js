'use strict';

const mongoose = require('mongoose');

const statementSchema = new mongoose.Schema({
    entityId:    { type: String, required: true, index: true }, // loaneeId or loanId
    entityType:  { type: String, enum: ['loanee', 'loan', 'investor', 'consultant'], default: 'loanee' },
    r2Key:       { type: String, required: true },
    dataHash:    { type: String, required: true },
    generatedAt: { type: Date,   default: Date.now },
});

// Only need the latest per loanee for hash comparison
statementSchema.index({ entityId: 1, entityType: 1, generatedAt: -1 });

module.exports = mongoose.model('Statement', statementSchema);
