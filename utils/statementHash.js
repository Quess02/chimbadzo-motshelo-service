'use strict';

const crypto = require('crypto');

/**
 * Produces a stable SHA-256 hash of the data that goes into a statement.
 * Only fields that would visibly change the PDF content are included.
 */
function hashStatementData(loans, repayments) {
    const loanSnapshot = loans.map(l => ({
        loanId:          l.loanId,
        principal:       l.principal,
        balanceDue:      l.balanceDue,
        interestAccrued: l.interestAccrued,
        cycles:          l.cycles,
        status:          l.status,
        issueDate:       l.issueDate,
        maturityDate:    l.maturityDate,
    }));

    const repaymentSnapshot = repayments.map(r => ({
        repaymentId: r.repaymentId,
        loanId:      r.loanId,
        amount:      r.amount,
        paymentDate: r.paymentDate,
    }));

    const payload = JSON.stringify({ loans: loanSnapshot, repayments: repaymentSnapshot });
    return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Hash for a single loan statement (ledger deduplication).
 * Covers loan state + every repayment that feeds the ledger.
 */
function hashLoanStatementData(loan, repayments) {
    const loanSnapshot = {
        loanId:          loan.loanId,
        principal:       loan.principal,
        interestAccrued: loan.interestAccrued,
        balanceDue:      loan.balanceDue,
        totalRepaid:     loan.totalRepaid,
        cycles:          loan.cycles,
        status:          loan.status,
        issueDate:       loan.issueDate,
        dueDate:         loan.dueDate,
    }
    const repaymentSnapshot = repayments.map(r => ({
        repaymentId: r.repaymentId,
        amount:      r.amount,
        paymentDate: r.paymentDate,
    }))
    const payload = JSON.stringify({ loan: loanSnapshot, repayments: repaymentSnapshot })
    return crypto.createHash('sha256').update(payload).digest('hex')
}

module.exports = { hashStatementData, hashLoanStatementData };
