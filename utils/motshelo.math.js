'use strict';

/**
 * Calculate interest due on a loan for a given number of months.
 * Flat rate: principal × rate% × months
 * @param {number} principal
 * @param {number} monthlyRatePct  e.g. 10 for 10%
 * @param {number} months
 */
const flatInterest = (principal, monthlyRatePct, months) =>
    Math.round(principal * (monthlyRatePct / 100) * months * 100) / 100;

/**
 * Calculate the monthly interest accrued on the OUTSTANDING balance.
 * Used when recording repayments to split principal vs interest.
 * @param {number} outstandingBalance
 * @param {number} monthlyRatePct
 */
const monthlyInterestDue = (outstandingBalance, monthlyRatePct) =>
    Math.round(outstandingBalance * (monthlyRatePct / 100) * 100) / 100;

/**
 * Interest embedded in a carried-forward balance, via REVERSE percentage.
 * The takeover already includes the interest added when the balance was formed, so the
 * embedded portion = balance × r/(1+r)  (e.g. 1,100 at 10% → 100).
 *
 * Used ONLY for the cumulative figure shown in the Member Interest Summary and the
 * settlement interest pool — it is NOT part of the per-cycle entry.interest (which stays
 * loanThisCycle × rate for the ledger / Loans tab / Repayments).
 */
const carriedBalanceInterest = (takeover, monthlyRatePct) => {
    const r = (monthlyRatePct || 0) / 100;
    if (r <= 0 || !takeover) return 0;
    return Math.round(takeover * (r / (1 + r)) * 100) / 100;
};

/**
 * Calculate the penalty for a missed or partial contribution.
 * Pass the SHORTFALL (monthlyPremDue − monthlyPremPaid), not the full due amount.
 * Examples:
 *   fully missed (paid 0 of 300):  shortfall=300 → penalty=90  (30%)
 *   partial      (paid 150 of 300): shortfall=150 → penalty=45  (30%)
 * @param {number} shortfall      monthlyPremDue - monthlyPremPaid
 * @param {number} penaltyRatePct e.g. 30
 */
const missedContributionPenalty = (shortfall, penaltyRatePct) =>
    Math.round(shortfall * (penaltyRatePct / 100) * 100) / 100;

/**
 * Calculate prorated interest share for a walkaway.
 * @param {number} totalInterestPool   interest collected so far in the year
 * @param {number} activeAccounts      number of active accounts at year-end (or current)
 * @param {number} monthsInYear        total months in settlement year (e.g. 12 or 11)
 * @param {number} monthsActive        how many months this account was active
 */
const proratedInterestShare = (totalInterestPool, activeAccounts, monthsInYear, monthsActive) => {
    if (activeAccounts === 0) return 0;
    const fullShare = totalInterestPool / activeAccounts;
    return Math.round(fullShare * (monthsActive / monthsInYear) * 100) / 100;
};

/**
 * Calculate equal interest share (used at year end when everyone is in).
 */
const equalInterestShare = (totalInterestPool, activeAccounts) => {
    if (activeAccounts === 0) return 0;
    return Math.round((totalInterestPool / activeAccounts) * 100) / 100;
};

/**
 * Calculate total payout for an account at settlement.
 * payout = totalContributed + interestShare - outstandingLoanBalance
 * If payout is negative the member owes money back to the group.
 */
const settlementPayout = (totalContributed, interestShare, outstandingLoanBalance) =>
    Math.round((totalContributed + interestShare - outstandingLoanBalance) * 100) / 100;

module.exports = {
    flatInterest,
    monthlyInterestDue,
    carriedBalanceInterest,
    missedContributionPenalty,
    proratedInterestShare,
    equalInterestShare,
    settlementPayout,
};
