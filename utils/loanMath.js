'use strict'

/**
 * Single source of truth for all LMS loan calculations.
 * Both the controller (manual mature) and scheduler (auto mature) import from here.
 *
 * cycleDays defaults to 30 for backward-compat with pre-config loans in the DB.
 */

function computeDaysOut(issueDate) {
    return Math.floor((Date.now() - new Date(issueDate)) / 86400000)
}

/**
 * How many cycleDays-cycles have elapsed (including the current one).
 * Day 0..(cycleDays-1) → cycle 1
 * Day cycleDays..(2*cycleDays-1) → cycle 2
 */
function computeTargetCycles(daysOut, cycleDays = 30) {
    return Math.max(1, Math.floor(daysOut / cycleDays) + 1)
}

/**
 * A loan becomes Overdue once the first cycle has passed (+ grace days).
 */
function computeLoanStatus(loan, overdueGraceDays = 0) {
    if (loan.balanceDue <= 0) return 'Paid Off'
    const cycleDays = loan.cycleDays || 30
    if (computeDaysOut(loan.issueDate) >= cycleDays + overdueGraceDays) return 'Overdue'
    return 'Active'
}

/**
 * Replay every cycle 1..targetCycles from scratch, bucketing each repayment
 * into its cycle window. Gives historically correct balances regardless of
 * when maturation last ran.
 */
function replayBalance(loan, repayments, targetCycles) {
    const issueDate = new Date(loan.issueDate)
    const rate = loan.interestRate || 0.3
    const cycleDays = loan.cycleDays || 30
    let running = parseFloat(loan.principal.toFixed(2))
    let totalInterest = 0

    for (let c = 1; c <= targetCycles; c++) {
        if (running <= 0) break

        const cycleStart = new Date(issueDate)
        cycleStart.setDate(cycleStart.getDate() + (c - 1) * cycleDays)
        const cycleEnd = new Date(issueDate)
        cycleEnd.setDate(cycleEnd.getDate() + c * cycleDays)

        const interest = parseFloat((running * rate).toFixed(2))
        totalInterest = parseFloat((totalInterest + interest).toFixed(2))

        const cycleRepaid = repayments
            .filter(r => {
                const pd = new Date(r.paymentDate)
                return pd >= cycleStart && pd < cycleEnd
            })
            .reduce((sum, r) => sum + r.amount, 0)

        running = parseFloat(Math.max(0, running + interest - cycleRepaid).toFixed(2))
    }

    return { balanceDue: running, interestAccrued: totalInterest }
}

module.exports = { computeDaysOut, computeTargetCycles, computeLoanStatus, replayBalance }
