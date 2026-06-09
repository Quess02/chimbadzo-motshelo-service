'use strict';
const mongoose = require('mongoose');

const AccountSchema = new mongoose.Schema({
    accountNumber: { type: String, unique: true, trim: true },
    contributor:   { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true },
    alias:         { type: String, trim: true },   // e.g. "Main", "Second Name"
    status:        { type: String, enum: ['active', 'settled', 'walkaway'], default: 'active' },
    joinDate:      { type: Date, default: Date.now },
    yearJoined:    { type: Number },
    notes:         { type: String },
}, { timestamps: true });

// Auto-generate account number
AccountSchema.pre('save', async function (next) {
    if (!this.accountNumber) {
        const count = await mongoose.model('Account').countDocuments();
        this.accountNumber = `ACC-${String(count + 1).padStart(4, '0')}`;
    }
    if (!this.yearJoined) {
        this.yearJoined = this.joinDate ? new Date(this.joinDate).getFullYear() : new Date().getFullYear();
    }
    next();
});

module.exports = mongoose.model('Account', AccountSchema);
