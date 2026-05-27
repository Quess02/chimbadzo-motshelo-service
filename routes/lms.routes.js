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
} = require('../controller/lmsController')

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

// Repayments list + receipt
router.get('/repayments', getRepayments)
router.get('/repayments/:id/receipt', getRepaymentReceipt)

module.exports = router
