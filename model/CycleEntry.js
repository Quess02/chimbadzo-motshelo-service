'use strict';
const mongoose = require('mongoose');

/**
 * One row per active account per cycle — mirrors the Excel sheet.
 *
 * Columns:
 *  monthlyPremDue   — what the account owes this cycle (group.monthlyContribution)
 *  monthlyPremPaid  — what was actually paid
 *  contribStatus    — pending / paid / partial / missed
 *                     paid    = monthlyPremPaid >= monthlyPremDue
 *                     partial = 0 < monthlyPremPaid < monthlyPremDue
 *                     missed  = monthlyPremPaid === 0 (and not pending)
 *  takeover         — outstanding balance carried from previous cycle (loan balance at cycle open)
 *  loanThisCycle    — new loan disbursed during this cycle
 *  loanRef          — Loan document if created
 *  interest         — loanRate% of loanThisCycle (new-loan interest only); carried-balance
 *                     interest is embedded in the takeover (Repayments "Pay 10%" reverse %)
 *  interestCharged  — display flag: true once the cycle is closed (does NOT gate the value)
 *  missedPrem       — shortfall: monthlyPremDue − monthlyPremPaid (0 when fully paid)
 *  latePenaltyInt   — penaltyRate% of missedPrem (e.g. 30% of the shortfall)
 *  repaymentPaid    — payment made toward the previous-cycle balance (takeover); independent of monthlyPremPaid
 *  total            — takeover + loanThisCycle + interest + missedPrem + latePenaltyInt (gross owed, before repaymentPaid)
 */
const CycleEntrySchema = new mongoose.Schema({
    cycle:            { type: mongoose.Schema.Types.ObjectId, ref: 'Cycle', required: true },
    account:          { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true },

    // Contribution
    monthlyPremDue:   { type: Number, default: 300 },
    monthlyPremPaid:  { type: Number, default: 0 },
    contribStatus:    { type: String, enum: ['pending', 'paid', 'partial', 'missed'], default: 'pending' },

    // Carry-forward + new loans
    takeover:         { type: Number, default: 0 },   // outstanding loan balance at cycle open
    loanThisCycle:    { type: Number, default: 0 },   // new loan given in this cycle
    loanRef:          { type: mongoose.Schema.Types.ObjectId, ref: 'Loan', default: null },

    // Snapshot of group.contributorLoanRate at creation (like monthlyPremDue snapshots
    // the contribution). Lets the model derive interest with no external lookup.
    loanRate:         { type: Number, default: 10 },

    // Loan interest — derived as loanThisCycle × loanRate% (new-loan interest only).
    interest:         { type: Number, default: 0 },
    // Carried-balance interest — loanRate% of the carried balance AFTER this cycle's
    // repayment: (takeover − repaymentPaid) × loanRate%. This is how an unpaid balance
    // keeps earning 10%/cycle; paying it down reduces the interest the same cycle.
    carriedInterest:  { type: Number, default: 0 },
    interestCharged:  { type: Boolean, default: false },

    // Missed contribution penalty
    missedPrem:       { type: Number, default: 0 },
    latePenaltyInt:   { type: Number, default: 0 },

    // Repayment toward previous-cycle balance (independent of monthly contribution)
    repaymentPaid:    { type: Number, default: 0 },

    // Computed total (gross amount owed — does not subtract repaymentPaid)
    total:            { type: Number, default: 0 },

    notes:            { type: String },
}, { timestamps: true });

CycleEntrySchema.index({ cycle: 1, account: 1 }, { unique: true });

/**
 * SINGLE SOURCE OF TRUTH for the denormalised money fields.
 *
 *   interest        = loanThisCycle × loanRate%                    (new-loan interest)
 *   carriedInterest = max(0, takeover − repaymentPaid) × loanRate% (interest on the carried
 *                     balance AFTER this cycle's repayment — repay first, then charge 10%)
 *   total           = takeover + loanThisCycle + missedPrem + latePenaltyInt
 *                     + interest + carriedInterest                 (gross owed, before repayment)
 *   → outstanding (elsewhere) = total − repaymentPaid, which becomes next cycle's takeover.
 *
 * Charging carriedInterest on the post-repayment balance means a member who services
 * the interest holds their balance flat, and an unpaid balance compounds 10%/cycle.
 * The pre-save hook runs this on EVERY save, so stored figures never drift.
 */
CycleEntrySchema.methods.recomputeTotals = function () {
    const rate    = (this.loanRate ?? 10) / 100;
    const takeover = this.takeover ?? 0;
    const repaid   = this.repaymentPaid ?? 0;
    this.interest        = Math.round((this.loanThisCycle ?? 0) * rate * 100) / 100;
    this.carriedInterest = Math.round(Math.max(0, takeover - repaid) * rate * 100) / 100;
    this.total = Math.round(
        (takeover + (this.loanThisCycle ?? 0) + (this.missedPrem ?? 0) + (this.latePenaltyInt ?? 0)
            + this.interest + this.carriedInterest) * 100
    ) / 100;
    return this;
};

// Enforce the invariant on every persist — cannot be bypassed by any code path.
CycleEntrySchema.pre('save', function (next) {
    this.recomputeTotals();
    next();
});

module.exports = mongoose.model('CycleEntry', CycleEntrySchema);
