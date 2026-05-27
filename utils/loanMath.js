'use strict'

/**
 * Single source of truth for all LMS loan calculations.
 * Both the controller (manual mature) and scheduler (auto mature) import from here
 * so they are always in sync.
 */

function computeDaysOut(issueDate) {
    return Math.floor((Date.now() - new Date(issueDate)) / 86400000)
}

/**
 * How many 30-day cycles have elapsed (including the current one).
 * Day 0-29  → cycle 1  (targetCycles = 1)
 * Day 30-59 → cycle 2  (targetCycles = 2)
 */
function computeTargetCycles(daysOut) {
    return Math.max(1, Math.floor(daysOut / 30) + 1)
}

/**
 * A loan becomes Overdue on day 30 (the due date has passed).
 * daysOut >= 30 and still has balance → Overdue
 * daysOut <  30 and still has balance → Active
 */
function computeLoanStatus(loan) {
    if (loan.balanceDue <= 0) return 'Paid Off'
    if (computeDaysOut(loan.issueDate) >= 30) return 'Overdue'
    return 'Active'
}

/**
 * Replay every cycle 1..targetCycles from scratch, bucketing each repayment
 * into the 30-day window it falls in. This gives historically correct
 * opening/closing balances regardless of when maturation last ran.
 *
 * @param {object}   loan         - LmsLoan document (or plain object)
 * @param {object[]} repayments   - sorted ascending by paymentDate
 * @param {number}   targetCycles - how many cycles to replay through
 * @returns {{ balanceDue: number, interestAccrued: number }}
 */
function replayBalance(loan, repayments, targetCycles) {
    const issueDate = new Date(loan.issueDate)
    const rate = loan.interestRate || 0.3
    let running = parseFloat(loan.principal.toFixed(2))
    let totalInterest = 0

    for (let c = 1; c <= targetCycles; c++) {
        if (running <= 0) break

        const cycleStart = new Date(issueDate)
        cycleStart.setDate(cycleStart.getDate() + (c - 1) * 30)
        const cycleEnd = new Date(issueDate)
        cycleEnd.setDate(cycleEnd.getDate() + c * 30)

        const interest = parseFloat((running * rate).toFixed(2))
        totalInterest = parseFloat((totalInterest + interest).toFixed(2))

        const cycleRepaid = repayments
            .filter(r => { const pd = new Date(r.paymentDate); return pd >= cycleStart && pd < cycleEnd })
            .reduce((sum, r) => sum + r.amount, 0)

        running = parseFloat(Math.max(0, running + interest - cycleRepaid).toFixed(2))
    }

    return { balanceDue: running, interestAccrued: totalInterest }
}

module.exports = { computeDaysOut, computeTargetCycles, computeLoanStatus, replayBalance }
