'use strict';
const mongoose = require('mongoose');

const OutsiderSchema = new mongoose.Schema({
    fullName:          { type: String, required: true, trim: true },
    cellNumber:        { type: String, required: true, trim: true },
    idNumber:          { type: String, trim: true },
    email:             { type: String, trim: true, lowercase: true },
    dateOfBirth:       { type: Date },
    linkedContributor: { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
    customRate:        { type: Number, default: null }, // overrides group outsider rate if set
    isActive:          { type: Boolean, default: true },
    notes:             { type: String },
}, { timestamps: true });

module.exports = mongoose.model('Outsider', OutsiderSchema);
