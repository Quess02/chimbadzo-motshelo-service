'use strict';
const mongoose = require('mongoose');

const ContributorSchema = new mongoose.Schema({
    fullName:    { type: String, required: true, trim: true },
    cellNumber:  { type: String, required: true, trim: true },
    idNumber:    { type: String, trim: true },
    email:       { type: String, trim: true, lowercase: true },
    dateOfBirth: { type: Date },
    isActive:    { type: Boolean, default: true },
    notes:       { type: String },
}, { timestamps: true });

module.exports = mongoose.model('Contributor', ContributorSchema);
