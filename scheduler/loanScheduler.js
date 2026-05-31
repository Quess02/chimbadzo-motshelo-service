'use strict'
const Agenda = require('agenda')
const LmsLoan = require('../model/LmsLoan')
const LmsRepayment = require('../model/LmsRepayment')
const Investor = require('../model/Investor')
const Consultant = require('../model/Consultant')
const { computeDaysOut, computeTargetCycles, computeLoanStatus, replayBalance } = require('../utils/loanMath')
const { sendLoanStatementEmail } = require('../services/loanStatementEmailService')
const { sendInvestorPortfolioEmail, sendConsultantPortfolioEmail } = require('../services/portfolioEmailService')
require('dotenv').config()

const agenda = new Agenda({
    db: {
        address: process.env.DB_URL || 'mongodb://localhost:27017/cash-loan',
        collection: 'loanJobs',
    },
    processEvery: '5 minutes',
    maxConcurrency: 1,
    defaultLockLifetime: 120000,
})

// ── Auto-mature all Active / Overdue loans with pending 30-day cycles ────────

agenda.define('auto mature loans', async () => {
    // Only process loans that still owe money — skip Paid Off entirely
    const loans = await LmsLoan.find({
        status: { $in: ['Active', 'Overdue'] },
        balanceDue: { $gt: 0 },
    })

    let processed = 0
    let totalCyclesApplied = 0

    for (const loan of loans) {
        const daysOut = computeDaysOut(loan.issueDate)
        const targetCycles = computeTargetCycles(daysOut, loan.cycleDays || 30)

        // Always sync daysOut + status even if no new cycle is due
        const newStatus = computeLoanStatus(loan)
        const needsCycleUpdate = loan.cycles < targetCycles
        const needsStatusUpdate = loan.daysOut !== daysOut || loan.status !== newStatus

        if (!needsCycleUpdate && !needsStatusUpdate) continue

        // Always replay to keep cumulative interestAccrued + balanceDue fresh
        const repayments = await LmsRepayment
            .find({ loanId: loan.loanId })
            .sort({ paymentDate: 1 })

        const { balanceDue, interestAccrued } = replayBalance(loan, repayments, targetCycles)

        if (needsCycleUpdate) {
            const applied = targetCycles - loan.cycles
            loan.cycles = targetCycles
            processed++
            totalCyclesApplied += applied
            console.log(`[Scheduler] ${loan.loanId}: +${applied} cycle(s) → balance BWP ${balanceDue}`)
        }

        loan.interestAccrued = interestAccrued
        loan.balanceDue = balanceDue
        loan.daysOut = daysOut
        loan.status = computeLoanStatus(loan)
        await loan.save()
    }

    if (processed === 0) {
        console.log('[Scheduler] auto mature loans: all loans up to date')
    } else {
        console.log(`[Scheduler] auto mature loans: ${processed} loan(s), ${totalCyclesApplied} cycle(s) applied`)
    }
})

// ── Helper: date range covering a single calendar day ─────────────────────

function dayRange(offsetDays) {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    start.setDate(start.getDate() + offsetDays)
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    return { $gte: start, $lt: end }
}

// ── Email reminder jobs ───────────────────────────────────────────────────────

agenda.define('loan 7-day reminders', async () => {
    const loans = await LmsLoan.find({
        status:  { $in: ['Active', 'Overdue'] },
        dueDate: dayRange(7),
    }).lean()

    for (const loan of loans) {
        try {
            await sendLoanStatementEmail(
                loan,
                `Loan Payment Reminder — 1 Week to Due Date (${loan.loanId})`,
                'Your loan is due in <strong>7 days</strong>. Please find your latest statement below and make the necessary arrangements.',
            )
        } catch (err) {
            console.error(`[Scheduler] 7-day reminder failed for ${loan.loanId}:`, err.message)
        }
    }
    console.log(`[Scheduler] 7-day reminders sent for ${loans.length} loan(s)`)
})

agenda.define('loan 1-day reminders', async () => {
    const loans = await LmsLoan.find({
        status:  { $in: ['Active', 'Overdue'] },
        dueDate: dayRange(1),
    }).lean()

    for (const loan of loans) {
        try {
            await sendLoanStatementEmail(
                loan,
                `Urgent: Loan Payment Due Tomorrow (${loan.loanId})`,
                'Your loan payment is due <strong>tomorrow</strong>. Please settle your outstanding balance to avoid additional interest charges.',
            )
        } catch (err) {
            console.error(`[Scheduler] 1-day reminder failed for ${loan.loanId}:`, err.message)
        }
    }
    console.log(`[Scheduler] 1-day reminders sent for ${loans.length} loan(s)`)
})

agenda.define('loan maturity notices', async () => {
    // Loans whose due date was yesterday — just crossed into overdue territory
    const loans = await LmsLoan.find({
        status:  { $in: ['Active', 'Overdue'] },
        dueDate: dayRange(-1),
    }).lean()

    for (const loan of loans) {
        try {
            await sendLoanStatementEmail(
                loan,
                `Loan Past Due — Immediate Action Required (${loan.loanId})`,
                'Your loan has <strong>passed its due date</strong>. Additional interest is now accruing on your outstanding balance. Please make payment as soon as possible.',
            )
        } catch (err) {
            console.error(`[Scheduler] maturity notice failed for ${loan.loanId}:`, err.message)
        }
    }
    console.log(`[Scheduler] Maturity notices sent for ${loans.length} loan(s)`)
})

// ── Monthly portfolio statements ───────────────────────────────────────────────

agenda.define('monthly investor statements', async () => {
    const now   = new Date()
    const label = now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    const subject   = `Your Monthly Investment Portfolio Statement — ${label}`
    const bodyNote  = `Please find your monthly investor portfolio statement for <strong>${label}</strong> attached. It includes a full summary of your capital position, active loans and repayments received.`

    const investors = await Investor.find({ status: 'Active', email: { $exists: true, $ne: '' } }).lean()
    let sent = 0
    for (const inv of investors) {
        try {
            await sendInvestorPortfolioEmail(inv.investorId, { subject, bodyNote, periodLabel: `Monthly — ${label}` })
            sent++
        } catch (err) {
            console.error(`[Scheduler] Monthly investor statement failed for ${inv.investorId}:`, err.message)
        }
    }
    console.log(`[Scheduler] Monthly investor statements: ${sent}/${investors.length} sent`)
})

agenda.define('monthly consultant statements', async () => {
    const now   = new Date()
    const label = now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    const subject  = `Your Monthly Consultant Portfolio Statement — ${label}`
    const bodyNote = `Please find your monthly consultant portfolio statement for <strong>${label}</strong> attached. It includes your full commission earnings, loan referrals and payout history.`

    const consultants = await Consultant.find({ status: 'Active', email: { $exists: true, $ne: '' } }).lean()
    let sent = 0
    for (const con of consultants) {
        try {
            await sendConsultantPortfolioEmail(con.consultantId, { subject, bodyNote, periodLabel: `Monthly — ${label}` })
            sent++
        } catch (err) {
            console.error(`[Scheduler] Monthly consultant statement failed for ${con.consultantId}:`, err.message)
        }
    }
    console.log(`[Scheduler] Monthly consultant statements: ${sent}/${consultants.length} sent`)
})

// ── Start ─────────────────────────────────────────────────────────────────────

;(async () => {
    await agenda.start()

    // Run once at startup to catch anything that matured while the server was down
    await agenda.now('auto mature loans')

    // Auto-maturation: daily at midnight
    await agenda.every('0 0 * * *', 'auto mature loans')

    // Email reminders: daily at 08:00
    await agenda.every('0 8 * * *', 'loan 7-day reminders')
    await agenda.every('0 8 * * *', 'loan 1-day reminders')
    await agenda.every('0 8 * * *', 'loan maturity notices')

    // Monthly portfolio statements: 1st of each month at 08:00
    await agenda.every('0 8 1 * *', 'monthly investor statements')
    await agenda.every('0 8 1 * *', 'monthly consultant statements')

    console.log('[Scheduler] Loan scheduler started (maturation at 00:00, reminders at 08:00, monthly statements on 1st)')
})()

const shutdown = async () => {
    await agenda.stop()
    process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
