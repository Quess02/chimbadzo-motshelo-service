const express = require('express')
const router = express.Router()
const auth = require('../middleware/auth')
const {
    getInvestors, createInvestor, getInvestor, updateInvestor, deleteInvestor,
    getLoanees, createLoanee, getLoanee, updateLoanee, deleteLoanee,
    getLoans, createLoan, getLoan, updateLoan, recordRepayment, getLoanSchedule, matureLoan,
    getIncomingFunds, createIncomingFund, getIncomingFund, updateIncomingFund, deleteIncomingFund,
    getRepayments,
    getDashboard,
    getAvailableCapital,
    getTransactionLog,
    generateLoaneeStatement,
    generateLoanStatement,
    getRepaymentReceipt,
    reverseRepayment,
    getReversals,
} = require('../controller/lmsController')
const { importLmsData } = require('../controller/lmsImportController')
const {
    getConsultants, createConsultant, getConsultant, updateConsultant, deleteConsultant,
    getCommissions, getCommission, forfeitCommission, manualPayout, getConsultantSummary,
} = require('../controller/consultantController')
const { getConfig, updateConfig } = require('../controller/lmsConfigController')

//router.use(auth)

// Dashboard + transaction log
router.get('/dashboard', getDashboard)
router.get('/available-capital', getAvailableCapital)
router.get('/transaction-log', getTransactionLog)

// Investors — full CRUD
router.get('/investors', getInvestors)
router.post('/investors', createInvestor)
router.get('/investors/:id', getInvestor)
router.put('/investors/:id', updateInvestor)
router.delete('/investors/:id', deleteInvestor)

// Loanees — full CRUD + statement
router.get('/loanees', getLoanees)
router.post('/loanees', createLoanee)
router.get('/loanees/:id', getLoanee)
router.put('/loanees/:id', updateLoanee)
router.delete('/loanees/:id', deleteLoanee)
router.post('/loanees/:id/statement', generateLoaneeStatement)

// Loans — CRUD + schedule + mature
router.get('/loans', getLoans)
router.post('/loans', createLoan)
router.get('/loans/:id', getLoan)
router.put('/loans/:id', updateLoan)
router.get('/loans/:id/schedule', getLoanSchedule)
router.post('/loans/:id/mature', matureLoan)
router.post('/loans/:id/repayments', recordRepayment)
router.post('/loans/:id/statement', generateLoanStatement)

// Incoming funds — full CRUD
router.get('/incoming-funds', getIncomingFunds)
router.post('/incoming-funds', createIncomingFund)
router.get('/incoming-funds/:id', getIncomingFund)
router.put('/incoming-funds/:id', updateIncomingFund)
router.delete('/incoming-funds/:id', deleteIncomingFund)

// Repayments list + receipt + reversal
router.get('/repayments', getRepayments)
router.get('/repayments/:id/receipt', getRepaymentReceipt)
router.post('/repayments/:id/reverse', reverseRepayment)

// Reversals log
router.get('/reversals', getReversals)

// Bulk import from Excel
router.post('/import', importLmsData)

// ── Consultants ────────────────────────────────────────────────────────────
router.get('/consultants', getConsultants)
router.post('/consultants', createConsultant)
router.get('/consultants/:id', getConsultant)
router.put('/consultants/:id', updateConsultant)
router.delete('/consultants/:id', deleteConsultant)
router.get('/consultants/:id/summary', getConsultantSummary)

// ── Commissions ────────────────────────────────────────────────────────────
router.get('/commissions', getCommissions)
router.get('/commissions/:id', getCommission)
router.post('/commissions/:id/forfeit', forfeitCommission)
router.post('/commissions/:id/payout', manualPayout)

// ── Config ─────────────────────────────────────────────────────────────────
router.get('/config', getConfig)
router.put('/config', updateConfig)

module.exports = router
