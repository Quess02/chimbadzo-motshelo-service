const mongoose = require('mongoose');
const {boolean} = require("joi");

const userSchema = new mongoose.Schema({
    email: {type: String, required: true, unique: true, lowercase: true, index: true},
    passwordHash: {type: String, required: true},
    authority: {type: [String], enum: ['ADMIN', 'USER'], default: ['USER']},
    profile:{
        firstName: {type: String},
        lastName: {type: String},
        country: {type: String},
        address: {type: String},
        city:{type: String},
        postalCode: {type: String},
        dialCode: {type: String},
        phoneNumber: {type: String},
        email:{type: String}
    },
    twoFA: {
        enabled: {type: Boolean, default: false},
        secret: {type: String},
        backupCodes: [{type: String}]
    },
    //otpRequested: {type: Boolean, default: false},
    passwordResetRequested: {type: Boolean, default: false},
    emailVerified: {type: Boolean, default: false},
    status: {type: String, enum: ['active', 'deactivated'], default: 'active'},
    isActive: {type: Boolean, default: true},
}, {timestamps: true});

module.exports = mongoose.model('User', userSchema);
