const crypto = require('crypto');
const moment = require('moment');

/**
 * Generate a unique reference number
 * Format: LNYYYYMMDDHHmmssXXX
 * XXX = random 3-digit number to avoid collisions
 */
exports.generateReferenceNumber = () => {
    const timestamp = moment().format('YYYYMMDDHHmmss'); // e.g., 20251017101530
    const randomSuffix = crypto.randomInt(100, 999);    // random 3-digit number
    return `${timestamp}${randomSuffix}`;
};

exports.setDefaultValue=(value, defaultValue)=>{
    return (value) ? value : defaultValue
}

exports.calculateDueDate = (gap, loanDate) => {
    return moment(loanDate).add(Number(gap), 'days').toDate();
};

