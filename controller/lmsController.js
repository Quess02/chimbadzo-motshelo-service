const Investor    = require('../model/Investor')
const LmsLoanee   = require('../model/LmsLoanee')
const LmsLoan     = require('../model/LmsLoan')
const IncomingFund = require('../model/IncomingFund')
const LmsRepayment = require('../model/LmsRepayment')
const LmsReversal  = require('../model/LmsReversal')
const Commission  = require('../model/Commission')
const Consultant  = require('../model/Consultant')
const LmsConfig   = require('../model/LmsConfig')
const { computeDaysOut, computeTargetCycles, computeLoanStatus, replayBalance } = require('../utils/loanMath')
const { uploadBuffer, getPresignedUrl } = require('../services/storageClient')

// ─── Commission helper ─────────────────────────────────────────────────────

async function processImmediateCommission(loan, config) {
    if (!loan.consultantId || !loan.commissionEnabled) return
    try {
        const rate  = config.commissionRate
        const model = loan.commissionModel || config.defaultCommissionModel
        const total = parseFloat((loan.principal * rate).toFixed(2))

        await Commission.create({
            consultantId:   loan.consultantId,
            consultantName: loan.consultantName,
            loanId:         loan.loanId,
            loaneeId:       loan.loaneeId,
            borrowerName:   loan.borrowerName,
            principal:      loan.principal,
            commissionRate: rate,
            totalCommission: total,
            model,
            status:      model === 'immediate' ? 'paid'   : 'pending',
            paidAmount:  model === 'immediate' ? total    : 0,
            payouts: model === 'immediate'
                ? [{ date: new Date(), amount: total, trigger: 'immediate' }]
                : [],
        })
    } catch (err) {
        console.error('[commission] Failed to create commission for loan', loan.loanId, err.message)
    }
}

async function processRepaymentCommission(loan, repayment, paid, newBalance) {
    if (!loan.consultantId || !loan.commissionEnabled) return
    try {
        const commission = await Commission.findOne({ loanId: loan.loanId })
        if (!commission) return
        if (commission.status === 'paid' || commission.status === 'forfeited') return

        const { model } = commission
        let payout = 0
        let trigger = 'repayment'

        if (model === 'partial') {
            // Commission proportion = (repayment / initialExpectedTotal) * totalCommission
            const initialExpectedTotal = parseFloat(
                (commission.principal + commission.principal * (loan.interestRate || 0.3)).toFixed(2)
            )
            const proportion = paid / initialExpectedTotal
            payout = Math.min(
                parseFloat((proportion * commission.totalCommission).toFixed(2)),
                parseFloat((commission.totalCommission - commission.paidAmount).toFixed(2))
            )
        } else if (model === 'after_repayment' && newBalance === 0) {
            // Loan fully settled — pay remaining commission
            payout  = parseFloat((commission.totalCommission - commission.paidAmount).toFixed(2))
            trigger = 'full_repayment'
        }

        if (payout <= 0) return

        commission.paidAmount = parseFloat((commission.paidAmount + payout).toFixed(2))
        commission.payouts.push({
            date:         new Date(),
            amount:       payout,
            trigger,
            repaymentId:  repayment.repaymentId,
        })
        commission.status =
            commission.paidAmount >= commission.totalCommission ? 'paid' : 'partial'
        await commission.save()
    } catch (err) {
        console.error('[commission] Failed to process repayment commission for loan', loan.loanId, err.message)
    }
}

// ─── Helpers ───────────────────────────────────────────────────────────────
const ok = (res, data, statusCode = 200) =>
    res.status(statusCode).json({ status: true, data })

const fail = (res, message, statusCode = 400) =>
    res.status(statusCode).json({ status: false, message })

// Enrich a loan object with live daysOut + status — only for non-Paid-Off loans
function enrichLoan(obj) {
    if (obj.status === 'Paid Off') return obj
    obj.daysOut = computeDaysOut(obj.issueDate)
    obj.status = computeLoanStatus(obj)
    return obj
}

// ─── INVESTORS ─────────────────────────────────────────────────────────────

async function getInvestors(req, res) {
    try {
        const { page = 1, limit = 20, search = '' } = req.query
        const filter = search
            ? { $or: [
                { fullName:   { $regex: search, $options: 'i' } },
                { investorId: { $regex: search, $options: 'i' } },
                { cellNumber: { $regex: search, $options: 'i' } },
                { email:      { $regex: search, $options: 'i' } },
            ] }
            : {}
        const result = await Investor.paginate(filter, {
            page: Number(page),
            limit: Number(limit),
            sort: { createdAt: -1 },
        })
        ok(res, result)
    } catch (e) { fail(res, e.message, 500) }
}

async function createInvestor(req, res) {
    try {
        const { fullName, idNumber, cellNumber, email, dateJoined } = req.body
        if (!fullName) return fail(res, 'fullName is required')
        const inv = await Investor.create({ fullName, idNumber, cellNumber, email, dateJoined })
        ok(res, inv, 201)
    } catch (e) {
        if (e.code === 11000) return fail(res, 'Investor already exists', 409)
        fail(res, e.message, 500)
    }
}

async function getInvestor(req, res) {
    try {
        const inv = await Investor.findById(req.params.id)
        if (!inv) return fail(res, 'Investor not found', 404)
        ok(res, inv)
    } catch (e) { fail(res, e.message, 500) }
}

async function updateInvestor(req, res) {
    try {
        const inv = await Investor.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true })
        if (!inv) return fail(res, 'Investor not found', 404)
        ok(res, inv)
    } catch (e) { fail(res, e.message, 500) }
}

async function deleteInvestor(req, res) {
    try {
        const inv = await Investor.findByIdAndDelete(req.params.id)
        if (!inv) return fail(res, 'Investor not found', 404)
        ok(res, { deleted: true })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── LOANEES ───────────────────────────────────────────────────────────────

async function getLoanees(req, res) {
    try {
        const { page = 1, limit = 50, search = '' } = req.query
        const filter = search
            ? { $or: [
                { fullName: { $regex: search, $options: 'i' } },
                { loaneeId: { $regex: search, $options: 'i' } },
                { cellNumber: { $regex: search, $options: 'i' } },
            ] }
            : {}
        const result = await LmsLoanee.paginate(filter, {
            page: Number(page),
            limit: Number(limit),
            sort: { createdAt: -1 },
        })
        ok(res, result)
    } catch (e) { fail(res, e.message, 500) }
}

async function createLoanee(req, res) {
    try {
        const { fullName, idNumber, cellNumber, email, dateOfBirth } = req.body
        if (!fullName) return fail(res, 'fullName is required')
        const ln = await LmsLoanee.create({ fullName, idNumber, cellNumber, email, dateOfBirth })
        ok(res, ln, 201)
    } catch (e) { fail(res, e.message, 500) }
}

async function getLoanee(req, res) {
    try {
        const ln = await LmsLoanee.findById(req.params.id)
        if (!ln) return fail(res, 'Loanee not found', 404)
        ok(res, ln)
    } catch (e) { fail(res, e.message, 500) }
}

async function updateLoanee(req, res) {
    try {
        const ln = await LmsLoanee.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true })
        if (!ln) return fail(res, 'Loanee not found', 404)
        ok(res, ln)
    } catch (e) { fail(res, e.message, 500) }
}

async function deleteLoanee(req, res) {
    try {
        const ln = await LmsLoanee.findByIdAndDelete(req.params.id)
        if (!ln) return fail(res, 'Loanee not found', 404)
        ok(res, { deleted: true })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── LOANS ─────────────────────────────────────────────────────────────────

async function getLoans(req, res) {
    try {
        const {
            page = 1, limit = 25,
            // Single status (legacy) or comma-separated multi-status
            status, statuses,
            search = '',
            // Voided filter: 'true' = only voided; anything else = exclude voided (default)
            voided,
            // Advanced filters
            loaneeId, investorId, consultantId,
            dueDateFrom, dueDateTo,
            balanceDueMin, balanceDueMax,
        } = req.query

        const filter = {}

        // Voided: opt-in only — by default exclude voided loans
        if (voided === 'true') {
            filter.voided = true
        } else {
            filter.voided = { $ne: true }
        }

        // Status — support legacy single value AND new comma-separated multi value
        const statusArr = statuses
            ? statuses.split(',').map((s) => s.trim()).filter(Boolean)
            : (status && status !== 'All' ? [status] : null)
        if (statusArr?.length) filter.status = { $in: statusArr }

        // Text search
        if (search) {
            filter.$or = [
                { borrowerName: { $regex: search, $options: 'i' } },
                { loanId:       { $regex: search, $options: 'i' } },
            ]
        }

        // Relational filters
        if (loaneeId)    filter.loaneeId    = loaneeId
        if (investorId)  filter.investorId  = investorId
        if (consultantId) filter.consultantId = consultantId

        // Due date range
        if (dueDateFrom || dueDateTo) {
            filter.dueDate = {}
            if (dueDateFrom) filter.dueDate.$gte = new Date(dueDateFrom)
            if (dueDateTo)   filter.dueDate.$lte = new Date(dueDateTo)
        }

        // Balance due range
        if (balanceDueMin !== undefined && balanceDueMin !== '') filter.balanceDue = { ...filter.balanceDue, $gte: Number(balanceDueMin) }
        if (balanceDueMax !== undefined && balanceDueMax !== '') filter.balanceDue = { ...filter.balanceDue, $lte: Number(balanceDueMax) }

        const loans = await LmsLoan.paginate(filter, {
            page:  Number(page),
            limit: Number(limit),
            sort:  { createdAt: -1 },
        })
        loans.docs = loans.docs.map((l) => enrichLoan(l.toObject()))
        ok(res, loans)
    } catch (e) { fail(res, e.message, 500) }
}

async function createLoan(req, res) {
    try {
        const {
            loaneeId, borrowerName, principal, issueDate,
            investorId, investorName,
            consultantId, consultantName, commissionEnabled, commissionModel,
            notes,
        } = req.body
        if (!loaneeId || !borrowerName || !principal) {
            return fail(res, 'loaneeId, borrowerName and principal are required')
        }

        const amount = Number(principal)
        if (amount <= 0) return fail(res, 'Principal must be greater than zero')

        // Available cash = non-reversed funds − non-voided principals + non-reversed repayments
        const [inAgg, outAgg, repAgg] = await Promise.all([
            IncomingFund.aggregate([
                { $match: { reversed: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$amount' } } },
            ]),
            LmsLoan.aggregate([
                { $match: { voided: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$principal' } } },
            ]),
            LmsRepayment.aggregate([
                { $match: { reversed: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$amount' } } },
            ]),
        ])
        const available = parseFloat(
            ((inAgg[0]?.total || 0) - (outAgg[0]?.total || 0) + (repAgg[0]?.total || 0)).toFixed(2)
        )
        if (amount > available) {
            return fail(res, `Insufficient funds. Available to issue: BWP ${available.toFixed(2)}`)
        }

        // Fetch config — bake rates into the loan record so historical loans are unaffected by later config changes
        const config = await LmsConfig.getConfig()

        const loan = await LmsLoan.create({
            loaneeId, borrowerName, principal: amount,
            issueDate: issueDate ? new Date(issueDate) : new Date(),
            investorId, investorName,
            consultantId:      consultantId || null,
            consultantName:    consultantName || null,
            commissionEnabled: !!(commissionEnabled && consultantId),
            commissionModel:   commissionModel || 'after_repayment',
            interestRate:      config.interestRate,
            cycleDays:         config.cycleDays,
            notes,
        })
        ok(res, loan, 201)

        // Background: commission + emails (non-blocking)
        setImmediate(async () => {
            // Commission
            await processImmediateCommission(loan.toObject(), config)

            const loanObj = loan.toObject()

            // 1. Loanee statement email
            try {
                const { sendLoanStatementEmail } = require('../services/loanStatementEmailService')
                await sendLoanStatementEmail(
                    loanObj,
                    `Your Loan Has Been Issued — Statement Enclosed (${loan.loanId})`,
                    `A loan of <strong>BWP ${Number(principal).toFixed(2)}</strong> has been issued to your account. Your first statement is attached below.`,
                )
            } catch (err) {
                console.error(`[createLoan] Loanee statement email failed for ${loan.loanId}:`, err.message)
            }

            // 2. Investor portfolio email
            if (loanObj.investorId) {
                try {
                    const { sendInvestorPortfolioEmail } = require('../services/portfolioEmailService')
                    await sendInvestorPortfolioEmail(loanObj.investorId, {
                        subject:     `New Loan Issued From Your Portfolio — ${loan.loanId}`,
                        bodyNote:    `A new loan of <strong>BWP ${Number(principal).toFixed(2)}</strong> has been issued to <strong>${loanObj.borrowerName}</strong> from your investment account. Your updated portfolio statement is attached.`,
                        periodLabel: `Loan Issued: ${loan.loanId}`,
                    })
                } catch (err) {
                    console.error(`[createLoan] Investor portfolio email failed for ${loan.loanId}:`, err.message)
                }
            }

            // 3. Consultant portfolio email
            if (loanObj.consultantId) {
                try {
                    const { sendConsultantPortfolioEmail } = require('../services/portfolioEmailService')
                    await sendConsultantPortfolioEmail(loanObj.consultantId, {
                        subject:     `New Loan Referred — Portfolio Update (${loan.loanId})`,
                        bodyNote:    `A loan of <strong>BWP ${Number(principal).toFixed(2)}</strong> has been issued to <strong>${loanObj.borrowerName}</strong> based on your referral. Your updated commission and portfolio statement is attached.`,
                        periodLabel: `Loan Issued: ${loan.loanId}`,
                    })
                } catch (err) {
                    console.error(`[createLoan] Consultant portfolio email failed for ${loan.loanId}:`, err.message)
                }
            }
        })
    } catch (e) { fail(res, e.message, 500) }
}

async function getLoan(req, res) {
    try {
        const loan = await LmsLoan.findById(req.params.id)
        if (!loan) return fail(res, 'Loan not found', 404)
        ok(res, enrichLoan(loan.toObject()))
    } catch (e) { fail(res, e.message, 500) }
}

async function updateLoan(req, res) {
    try {
        const allowed = [
            'borrowerName', 'notes', 'status',
            // Investor
            'investorId', 'investorName',
            // Consultant + commission
            'consultantId', 'consultantName', 'commissionEnabled', 'commissionModel',
        ]
        const update = {}
        allowed.forEach((k) => {
            if (req.body[k] !== undefined) {
                // Never allow null to slip in for commissionModel
                if (k === 'commissionModel') {
                    update[k] = req.body[k] || 'after_repayment'
                } else {
                    update[k] = req.body[k]
                }
            }
        })

        const prevLoan = await LmsLoan.findById(req.params.id)
        if (!prevLoan) return fail(res, 'Loan not found', 404)

        const loan = await LmsLoan.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true })

        // ── Side-effects when consultant changes ────────────────────────────
        const consultantChanged = update.consultantId !== undefined && update.consultantId !== prevLoan.consultantId
        if (consultantChanged) {
            const commission = await Commission.findOne({ loanId: loan.loanId })
            if (commission) {
                commission.consultantId   = update.consultantId   || commission.consultantId
                commission.consultantName = update.consultantName || commission.consultantName
                await commission.save()
            }
        }

        ok(res, enrichLoan(loan.toObject()))
    } catch (e) { fail(res, e.message, 500) }
}

// ─── Transaction reversal ──────────────────────────────────────────────────

async function reverseRepayment(req, res) {
    try {
        const { id } = req.params
        const { reason, reversedBy } = req.body
        if (!reason) return fail(res, 'reason is required')

        // Find the repayment
        const repayment = await LmsRepayment.findOne({ repaymentId: id })
                       ?? await LmsRepayment.findById(id)
        if (!repayment)          return fail(res, 'Repayment not found', 404)
        if (repayment.reversed)  return fail(res, 'This repayment has already been reversed')

        // Find the loan
        const loan = await LmsLoan.findOne({ loanId: repayment.loanId })
        if (!loan) return fail(res, 'Associated loan not found', 404)

        const loanBalanceBefore = parseFloat(loan.balanceDue.toFixed(2))

        // Reverse the repayment: subtract from totalRepaid, add back to balanceDue
        loan.totalRepaid = parseFloat(Math.max(0, loan.totalRepaid - repayment.amount).toFixed(2))
        loan.balanceDue  = parseFloat((loan.balanceDue + repayment.amount).toFixed(2))

        // If loan was Paid Off, reopen it
        if (loan.status === 'Paid Off') {
            loan.status = computeLoanStatus(loan)
        }
        await loan.save()

        const loanBalanceAfter = parseFloat(loan.balanceDue.toFixed(2))

        // Mark repayment as reversed
        repayment.reversed   = true
        repayment.reversalId = null   // filled after reversal doc is created
        await repayment.save()

        // Create reversal record
        const reversal = await LmsReversal.create({
            type:              'repayment',
            originalId:        repayment.repaymentId,
            loanId:            loan.loanId,
            loaneeId:          loan.loaneeId,
            borrowerName:      loan.borrowerName,
            amount:            repayment.amount,
            loanBalanceBefore,
            loanBalanceAfter,
            reason:            reason.trim(),
            reversedBy:        reversedBy || 'admin',
            originalRecord:    repayment.toObject(),
        })

        // Link reversal back to repayment
        repayment.reversalId = reversal.reversalId
        await repayment.save()

        // ── Commission: undo any payouts triggered by this repayment ─────────
        setImmediate(async () => {
            try {
                const commission = await Commission.findOne({ loanId: loan.loanId })
                if (!commission) return
                const triggered = commission.payouts.filter((p) => p.repaymentId === repayment.repaymentId)
                if (triggered.length === 0) return

                const undoAmount = triggered.reduce((s, p) => s + p.amount, 0)
                commission.payouts   = commission.payouts.filter((p) => p.repaymentId !== repayment.repaymentId)
                commission.paidAmount = parseFloat(Math.max(0, commission.paidAmount - undoAmount).toFixed(2))

                if (commission.status === 'paid' && commission.paidAmount < commission.totalCommission) {
                    commission.status = commission.paidAmount > 0 ? 'partial' : 'pending'
                }
                await commission.save()
            } catch (err) {
                console.error('[reversal] Commission undo failed:', err.message)
            }
        })

        ok(res, { reversal, loan: enrichLoan(loan.toObject()), repayment })
    } catch (e) { fail(res, e.message, 500) }
}

async function getReversals(req, res) {
    try {
        const { page = 1, limit = 20, loanId } = req.query
        const filter = loanId ? { loanId } : {}
        const result = await LmsReversal.paginate(filter, {
            page: Number(page),
            limit: Number(limit),
            sort: { createdAt: -1 },
        })
        ok(res, result)
    } catch (e) { fail(res, e.message, 500) }
}

// ─── REVERSE INCOMING FUND ─────────────────────────────────────────────────

async function reverseFund(req, res) {
    try {
        const { id } = req.params
        const { reason, reversedBy } = req.body
        if (!reason) return fail(res, 'reason is required')

        const fund = await IncomingFund.findOne({ fundId: id })
                  ?? await IncomingFund.findById(id)
        if (!fund)          return fail(res, 'Fund not found', 404)
        if (fund.reversed)  return fail(res, 'This fund has already been reversed')

        fund.reversed = true
        await fund.save()

        const reversal = await LmsReversal.create({
            type:           'fund',
            originalId:     fund.fundId,
            amount:         fund.amount,
            reason:         reason.trim(),
            reversedBy:     reversedBy || 'admin',
            originalRecord: fund.toObject(),
        })

        fund.reversalId = reversal.reversalId
        await fund.save()

        ok(res, { reversal, fund })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── VOID LOAN ─────────────────────────────────────────────────────────────

async function voidLoan(req, res) {
    try {
        const { id } = req.params
        const { reason, reversedBy } = req.body
        if (!reason) return fail(res, 'reason is required')

        const loan = await LmsLoan.findById(id)
                  ?? await LmsLoan.findOne({ loanId: id })
        if (!loan)         return fail(res, 'Loan not found', 404)
        if (loan.voided)   return fail(res, 'This loan has already been voided')

        // Cannot void if active (non-reversed) repayments exist
        const activeRepayments = await LmsRepayment.countDocuments({
            loanId: loan.loanId,
            reversed: { $ne: true },
        })
        if (activeRepayments > 0) {
            return fail(res,
                `Cannot void loan with ${activeRepayments} active repayment(s). Reverse all repayments first.`
            )
        }

        loan.voided     = true
        loan.voidedAt   = new Date()
        loan.voidReason = reason.trim()
        await loan.save()

        const reversal = await LmsReversal.create({
            type:           'loan',
            originalId:     loan.loanId,
            borrowerName:   loan.borrowerName,
            amount:         loan.principal,
            reason:         reason.trim(),
            reversedBy:     reversedBy || 'admin',
            originalRecord: loan.toObject(),
        })

        // Forfeit any commission linked to this loan (non-blocking)
        setImmediate(async () => {
            try {
                const commission = await Commission.findOne({ loanId: loan.loanId })
                if (commission && commission.status !== 'forfeited') {
                    commission.status          = 'forfeited'
                    commission.forfeitedAt     = new Date()
                    commission.forfeitedReason = `Loan ${loan.loanId} voided: ${reason.trim()}`
                    await commission.save()
                    console.log(`[void] Commission ${commission.commissionId} forfeited for voided loan ${loan.loanId}`)
                }
            } catch (err) {
                console.error('[void] Commission forfeit failed:', err.message)
            }
        })

        ok(res, { reversal, loan: loan.toObject() })
    } catch (e) { fail(res, e.message, 500) }
}

async function getLoanSchedule(req, res) {
    try {
        const loan = await LmsLoan.findById(req.params.id)
        if (!loan) return fail(res, 'Loan not found', 404)

        const repayments = await LmsRepayment
            .find({ loanId: loan.loanId })
            .sort({ paymentDate: 1 })

        const issueDate = new Date(loan.issueDate)
        const cycleDays = loan.cycleDays || 30
        const daysOut = computeDaysOut(loan.issueDate)
        const elapsedCycles = computeTargetCycles(daysOut, cycleDays)
        const displayCycles = Math.max(elapsedCycles + 2, 6)

        const schedule = []
        let runningBalance = parseFloat(loan.principal.toFixed(2))
        const rate = loan.interestRate || 0.3

        for (let c = 1; c <= displayCycles; c++) {
            if (runningBalance <= 0) break

            const cycleStart = new Date(issueDate)
            cycleStart.setDate(cycleStart.getDate() + (c - 1) * cycleDays)
            const cycleEnd = new Date(issueDate)
            cycleEnd.setDate(cycleEnd.getDate() + c * cycleDays)

            const openingBalance = runningBalance
            const interest = parseFloat((openingBalance * rate).toFixed(2))

            const cycleRepaid = repayments
                .filter(r => {
                    const pd = new Date(r.paymentDate)
                    return pd >= cycleStart && pd < cycleEnd
                })
                .reduce((sum, r) => sum + r.amount, 0)

            const closingBalance = parseFloat(Math.max(0, openingBalance + interest - cycleRepaid).toFixed(2))

            schedule.push({
                cycle: c,
                date: cycleStart.toISOString().split('T')[0],
                openingBalance,
                interestApplied: interest,
                repayments: parseFloat(cycleRepaid.toFixed(2)),
                closingBalance,
                elapsed: c <= elapsedCycles,
                applied: c <= loan.cycles,
            })

            runningBalance = closingBalance
        }

        ok(res, { schedule, currentCycles: loan.cycles, elapsedCycles, balanceDue: loan.balanceDue })
    } catch (e) { fail(res, e.message, 500) }
}

async function matureLoan(req, res) {
    try {
        const loan = await LmsLoan.findById(req.params.id)
        if (!loan) return fail(res, 'Loan not found', 404)
        if (loan.status === 'Paid Off') return fail(res, 'Loan is already paid off')

        const daysOut = computeDaysOut(loan.issueDate)
        const cycleDays = loan.cycleDays || 30
        const targetCycles = computeTargetCycles(daysOut, cycleDays)

        if (loan.cycles >= targetCycles) {
            return fail(res, 'No new cycles to apply — next maturation not due yet')
        }

        const repayments = await LmsRepayment.find({ loanId: loan.loanId }).sort({ paymentDate: 1 })
        const { balanceDue, interestAccrued } = replayBalance(loan, repayments, targetCycles)

        const applied = targetCycles - loan.cycles
        loan.daysOut = daysOut
        loan.cycles = targetCycles
        loan.interestAccrued = interestAccrued
        loan.balanceDue = balanceDue
        loan.status = computeLoanStatus(loan)
        await loan.save()

        ok(res, { loan, cyclesApplied: applied })
    } catch (e) { fail(res, e.message, 500) }
}

async function recordRepayment(req, res) {
    try {
        const loan = await LmsLoan.findById(req.params.id)
        if (!loan) return fail(res, 'Loan not found', 404)
        if (loan.balanceDue <= 0) return fail(res, 'Loan is already paid off')

        const { amount, paymentDate, notes } = req.body
        const paid = parseFloat(amount)
        if (!paid || paid <= 0) return fail(res, 'Amount must be greater than zero')
        if (paid > loan.balanceDue) {
            return fail(res, `Amount exceeds balance due. Maximum payment: BWP ${loan.balanceDue.toFixed(2)}`)
        }

        const balanceBefore = parseFloat(loan.balanceDue.toFixed(2))
        const newTotalRepaid = parseFloat((loan.totalRepaid + paid).toFixed(2))
        const newBalance = parseFloat(Math.max(0, loan.balanceDue - paid).toFixed(2))

        loan.totalRepaid = newTotalRepaid
        loan.balanceDue = newBalance
        loan.status = newBalance === 0 ? 'Paid Off' : computeLoanStatus(loan)
        await loan.save()

        const repayment = await LmsRepayment.create({
            loanId:       loan.loanId,
            loaneeId:     loan.loaneeId,
            borrowerName: loan.borrowerName,
            paymentDate:  paymentDate ? new Date(paymentDate) : new Date(),
            amount:       paid,
            balanceBefore,
            balanceAfter: newBalance,
            notes,
        })

        // ── Commission payout (non-blocking) ─────────────────────────────────
        setImmediate(() => processRepaymentCommission(loan.toObject(), repayment.toObject(), paid, newBalance))

        // ── Generate receipt PDF + email in the background (non-blocking) ────
        setImmediate(async () => {
            try {
                const { buildReceiptHtml } = require('../utils/receiptHtml')
                const { post }             = require('../services/commonClient')
                const pdf                  = require('html-pdf')

                const html = buildReceiptHtml(repayment.toObject(), loan.toObject())
                const pdfBuffer = await new Promise((resolve, reject) => {
                    pdf.create(html, {
                        format:      'A4',
                        orientation: 'portrait',
                        border:      { top: '0mm', right: '0mm', bottom: '8mm', left: '0mm' },
                        timeout:     30000,
                    }).toBuffer((err, buf) => err ? reject(err) : resolve(buf))
                })

                const key = `lms/receipts/${loan.loaneeId}/${repayment.repaymentId}.pdf`
                await uploadBuffer(key, pdfBuffer)
                await LmsRepayment.findByIdAndUpdate(repayment._id, { receiptKey: key })
                console.log(`[receipt] Generated for ${repayment.repaymentId}`)

                // Email receipt to loanee if they have an email address
                const loanee = await LmsLoanee.findOne({ loaneeId: loan.loaneeId })
                if (loanee?.email) {
                    const fmt = n => Number(n || 0).toLocaleString('en-BW', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                    const receiptUrl = await getPresignedUrl(key, 7 * 24 * 3600)
                    const isSettled  = newBalance === 0

                    const emailHtml = `
<p>Dear ${loanee.fullName},</p>
<p>We have received your payment of <strong>BWP ${fmt(paid)}</strong> for loan <strong>${loan.loanId}</strong>. Your official receipt is ready to download.</p>
<table style="margin:16px 0;border-collapse:collapse;font-size:14px;">
  <tr><td style="color:#6b7280;padding:4px 12px 4px 0;">Receipt No.</td><td style="font-weight:700;font-family:monospace;">${repayment.repaymentId}</td></tr>
  <tr><td style="color:#6b7280;padding:4px 12px 4px 0;">Amount Paid</td><td style="font-weight:700;color:#166534;">BWP ${fmt(paid)}</td></tr>
  <tr><td style="color:#6b7280;padding:4px 12px 4px 0;">Balance Before</td><td>BWP ${fmt(balanceBefore)}</td></tr>
  <tr><td style="color:#6b7280;padding:4px 12px 4px 0;">Balance After</td><td style="font-weight:700;color:${isSettled ? '#166534' : '#dc2626'};">BWP ${fmt(newBalance)}</td></tr>
</table>
${isSettled ? '<p style="color:#166534;font-weight:700;">&#10003; Your loan has been fully settled. Thank you!</p>' : ''}
<p>
  <a href="${receiptUrl}" style="display:inline-block;background:#14532d;color:#fff;padding:10px 24px;border-radius:6px;text-decoration:none;font-weight:700;">
    Download Receipt
  </a>
</p>
<p style="font-size:12px;color:#9ca3af;">This link expires in 7 days.</p>`

                    await post('/internal/email/send', {
                        to:      loanee.email,
                        subject: `Payment Receipt — BWP ${fmt(paid)} received (${repayment.repaymentId})`,
                        html:    emailHtml,
                    })
                    console.log(`[receipt] Email sent to ${loanee.email} for ${repayment.repaymentId}`)
                }
            } catch (err) {
                console.error(`[receipt] Failed for ${repayment.repaymentId}:`, err.message)
            }
        })

        ok(res, { loan, repayment }, 201)
    } catch (e) { fail(res, e.message, 500) }
}

async function getRepaymentReceipt(req, res) {
    try {
        const repayment = await LmsRepayment.findOne({ repaymentId: req.params.id })
                       ?? await LmsRepayment.findById(req.params.id)
        if (!repayment) return fail(res, 'Repayment not found', 404)

        // Generate once on first request (covers seeded / historical repayments)
        if (!repayment.receiptKey) {
            const loan = await LmsLoan.findOne({ loanId: repayment.loanId })
                      ?? await LmsLoan.findById(repayment.loanId)
            if (!loan) return fail(res, 'Associated loan not found', 404)

            const { buildReceiptHtml } = require('../utils/receiptHtml')
            const pdf = require('html-pdf')

            const html = buildReceiptHtml(repayment.toObject(), loan.toObject())
            const pdfBuffer = await new Promise((resolve, reject) => {
                pdf.create(html, {
                    format:      'A4',
                    orientation: 'portrait',
                    border:      { top: '0mm', right: '0mm', bottom: '8mm', left: '0mm' },
                    timeout:     30000,
                }).toBuffer((err, buf) => err ? reject(err) : resolve(buf))
            })

            const key = `lms/receipts/${loan.loaneeId}/${repayment.repaymentId}.pdf`
            await uploadBuffer(key, pdfBuffer)
            await LmsRepayment.findByIdAndUpdate(repayment._id, { receiptKey: key })
            repayment.receiptKey = key
        }

        const url = await getPresignedUrl(repayment.receiptKey, 3600)
        ok(res, { url, repaymentId: repayment.repaymentId, receiptKey: repayment.receiptKey })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── INCOMING FUNDS ────────────────────────────────────────────────────────

async function getIncomingFunds(req, res) {
    try {
        const { page = 1, limit = 20, search = '', investorId } = req.query
        const filter = {}
        if (investorId) filter.investorId = investorId
        if (search) {
            filter.$or = [
                { description:   { $regex: search, $options: 'i' } },
                { investorName:  { $regex: search, $options: 'i' } },
                { reference:     { $regex: search, $options: 'i' } },
                { fundId:        { $regex: search, $options: 'i' } },
            ]
        }
        const result = await IncomingFund.paginate(filter, {
            page: Number(page),
            limit: Number(limit),
            sort: { date: -1 },
        })
        ok(res, result)
    } catch (e) { fail(res, e.message, 500) }
}

async function createIncomingFund(req, res) {
    try {
        const { date, description, amount, reference, notes, investorId, investorName } = req.body
        if (!description || !amount || !investorId || !investorName) {
            return fail(res, 'description, amount, investorId and investorName are required')
        }
        const fund = await IncomingFund.create({
            date: date ? new Date(date) : new Date(),
            description, amount: Number(amount), reference, notes, investorId, investorName,
        })
        ok(res, fund, 201)
    } catch (e) { fail(res, e.message, 500) }
}

async function getIncomingFund(req, res) {
    try {
        const fund = await IncomingFund.findById(req.params.id)
        if (!fund) return fail(res, 'Fund not found', 404)
        ok(res, fund)
    } catch (e) { fail(res, e.message, 500) }
}

async function updateIncomingFund(req, res) {
    try {
        const allowed = ['date', 'description', 'amount', 'reference', 'notes', 'investorId', 'investorName']
        const update = {}
        allowed.forEach((k) => { if (req.body[k] !== undefined) update[k] = req.body[k] })
        if (update.date) update.date = new Date(update.date)
        if (update.amount) update.amount = Number(update.amount)
        const fund = await IncomingFund.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true })
        if (!fund) return fail(res, 'Fund not found', 404)
        ok(res, fund)
    } catch (e) { fail(res, e.message, 500) }
}

async function deleteIncomingFund(req, res) {
    try {
        const fund = await IncomingFund.findByIdAndDelete(req.params.id)
        if (!fund) return fail(res, 'Fund not found', 404)
        ok(res, { deleted: true })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── REPAYMENTS ────────────────────────────────────────────────────────────

async function getRepayments(req, res) {
    try {
        const { page = 1, limit = 20, loanId, search = '' } = req.query
        const filter = {}
        if (loanId) filter.loanId = loanId
        if (search) {
            filter.$or = [
                { borrowerName: { $regex: search, $options: 'i' } },
                { repaymentId:  { $regex: search, $options: 'i' } },
                { loanId:       { $regex: search, $options: 'i' } },
            ]
        }
        const result = await LmsRepayment.paginate(filter, {
            page: Number(page),
            limit: Number(limit),
            sort: { paymentDate: -1 },
        })
        ok(res, result)
    } catch (e) { fail(res, e.message, 500) }
}

// ─── DASHBOARD ─────────────────────────────────────────────────────────────

async function getDashboard(req, res) {
    try {
        // Exclude voided loans, reversed funds, and reversed repayments from all calculations
        const [loans, funds, repayments] = await Promise.all([
            LmsLoan.find({ voided: { $ne: true } }),
            IncomingFund.find({ reversed: { $ne: true } }),
            LmsRepayment.find({ reversed: { $ne: true } }),
        ])

        // Recompute live daysOut + status — skip Paid Off loans
        const liveLoans = loans.map((l) => enrichLoan(l.toObject()))

        const totalCapital         = funds.reduce((s, f) => s + f.amount, 0)
        const totalRepaid          = repayments.reduce((s, r) => s + r.amount, 0)
        const totalPrincipalLoaned = liveLoans.reduce((s, l) => s + l.principal, 0)
        const totalInterestAccrued = liveLoans.reduce((s, l) => s + l.interestAccrued, 0)
        const totalBalanceDue      = liveLoans
            .filter((l) => l.status !== 'Paid Off')
            .reduce((s, l) => s + l.balanceDue, 0)
        const activeCount  = liveLoans.filter((l) => l.status !== 'Paid Off').length
        const cashBalance  = parseFloat((totalCapital - totalPrincipalLoaned + totalRepaid).toFixed(2))

        const statusBreakdown = {
            Active:    liveLoans.filter((l) => l.status === 'Active').length,
            Overdue:   liveLoans.filter((l) => l.status === 'Overdue').length,
            'Paid Off': liveLoans.filter((l) => l.status === 'Paid Off').length,
        }

        ok(res, {
            cashBalance,
            totalCapital,
            totalLoanedOut: totalPrincipalLoaned,
            totalInterestAccrued,
            totalBalanceDue,
            totalRepaid,
            activeLoansCount: activeCount,
            totalLoans: liveLoans.length,
            statusBreakdown,
        })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── AVAILABLE CAPITAL ─────────────────────────────────────────────────────

async function getAvailableCapital(req, res) {
    try {
        // Exclude reversed funds, voided loans, and reversed repayments
        const [inAgg, outAgg, repAgg] = await Promise.all([
            IncomingFund.aggregate([
                { $match: { reversed: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$amount' } } },
            ]),
            LmsLoan.aggregate([
                { $match: { voided: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$principal' } } },
            ]),
            LmsRepayment.aggregate([
                { $match: { reversed: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$amount' } } },
            ]),
        ])
        const totalIn       = inAgg[0]?.total  || 0
        const totalDeployed = outAgg[0]?.total  || 0
        const totalRepaid   = repAgg[0]?.total  || 0
        const available     = parseFloat((totalIn - totalDeployed + totalRepaid).toFixed(2))
        ok(res, { available, totalIn, totalDeployed, totalRepaid })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── TRANSACTION LOG ───────────────────────────────────────────────────────

async function getTransactionLog(req, res) {
    try {
        const { page = 1, limit = 50, type: typeFilter, search = '' } = req.query

        const [funds, repayments, loans, reversals] = await Promise.all([
            IncomingFund.find().sort({ date: 1 }),
            LmsRepayment.find().sort({ paymentDate: 1 }),
            LmsLoan.find().sort({ issueDate: 1 }),
            LmsReversal.find().sort({ createdAt: 1 }),
        ])

        // Count active (non-reversed) repayments per loan to determine voidability
        const activeRepCountByLoan = {}
        repayments.forEach((r) => {
            if (!r.reversed) {
                activeRepCountByLoan[r.loanId] = (activeRepCountByLoan[r.loanId] || 0) + 1
            }
        })

        const entries = []

        funds.forEach((f) => {
            entries.push({
                id:          f.fundId,
                mongoId:     String(f._id),
                date:        f.date,
                type:        'Incoming Fund',
                description: f.description,
                reference:   f.investorName,
                amount:      f.amount,
                effect:      f.amount,   // always keep original effect; reversal entry offsets it
                reversed:    !!f.reversed,
                reversible:  !f.reversed,
                reversalId:  f.reversalId || null,
                cannotReverseReason: null,
            })
        })

        loans.forEach((l) => {
            const activeReps = activeRepCountByLoan[l.loanId] || 0
            entries.push({
                id:          l.loanId,
                mongoId:     String(l._id),
                date:        l.issueDate,
                type:        'Loan Issued',
                description: `Loan issued — ${l.borrowerName}`,
                reference:   l.loanId,
                amount:      l.principal,
                effect:      -l.principal,
                reversed:    !!l.voided,
                reversible:  !l.voided && activeReps === 0,
                reversalId:  null,
                cannotReverseReason: !l.voided && activeReps > 0
                    ? `Has ${activeReps} active repayment(s) — reverse them first`
                    : null,
            })
        })

        repayments.forEach((r) => {
            entries.push({
                id:          r.repaymentId,
                mongoId:     String(r._id),
                date:        r.paymentDate,
                type:        'Repayment',
                description: `Repayment — ${r.borrowerName}`,
                reference:   r.loanId,
                amount:      r.amount,
                effect:      r.amount,
                reversed:    !!r.reversed,
                reversible:  !r.reversed,
                reversalId:  r.reversalId || null,
                cannotReverseReason: null,
            })
        })

        reversals.forEach((rv) => {
            // Reversal effect offsets the original: repayment/fund reversals subtract; loan void adds back
            const rvEffect = rv.type === 'loan' ? rv.amount : -rv.amount
            entries.push({
                id:          rv.reversalId,
                mongoId:     String(rv._id),
                date:        rv.createdAt,
                type:        'Reversal',
                description: `[${rv.type.toUpperCase()} REVERSED] ${rv.originalId} — ${rv.reason}`,
                reference:   rv.originalId,
                amount:      rv.amount,
                effect:      rvEffect,
                reversed:    false,
                reversible:  false,
                reversalId:  null,
                cannotReverseReason: null,
                reversalType: rv.type,
            })
        })

        // Sort all entries chronologically
        entries.sort((a, b) => new Date(a.date) - new Date(b.date))

        // Apply type + search filters before cumulative balance (so filter doesn't break running total)
        // We compute balance on FULL set, then paginate
        let balance = 0
        const withBalance = entries.map((e) => {
            balance = parseFloat((balance + e.effect).toFixed(2))
            return { ...e, cumulativeBalance: balance }
        })

        // Filter after balance calculation (so balance column stays accurate to full ledger)
        let filtered = withBalance
        if (typeFilter && typeFilter !== 'all') {
            filtered = filtered.filter((e) => e.type === typeFilter)
        }
        if (search) {
            const s = search.toLowerCase()
            filtered = filtered.filter((e) =>
                (e.description || '').toLowerCase().includes(s) ||
                (e.reference   || '').toLowerCase().includes(s) ||
                (e.id          || '').toLowerCase().includes(s)
            )
        }

        // Show newest first then paginate
        const reversed_log = [...filtered].reverse()
        const pageNum  = Number(page)
        const limitNum = Number(limit)
        const start    = (pageNum - 1) * limitNum
        const paginated = reversed_log.slice(start, start + limitNum)

        ok(res, {
            docs:       paginated,
            totalDocs:  filtered.length,
            totalPages: Math.ceil(filtered.length / limitNum),
            page:       pageNum,
        })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── STATEMENT ─────────────────────────────────────────────────────────────

const Statement                        = require('../model/statement.model')
const { hashStatementData, hashLoanStatementData } = require('../utils/statementHash')

async function generateLoaneeStatement(req, res) {
    try {
        const { id } = req.params
        const loanee = await LmsLoanee.findOne({ loaneeId: id }) ?? await LmsLoanee.findById(id)
        if (!loanee) return fail(res, 'Loanee not found', 404)

        const loans = await LmsLoan.find({ loaneeId: loanee.loaneeId }).sort({ issueDate: 1 })
        const loanIds = loans.map(l => l.loanId)
        const repayments = await LmsRepayment.find({ loanId: { $in: loanIds } }).sort({ paymentDate: 1 })

        // ── Deduplication: skip regeneration if data hasn't changed ──────────
        const currentHash = hashStatementData(
            loans.map(l => l.toObject()),
            repayments.map(r => r.toObject()),
        )

        const latest = await Statement
            .findOne({ entityId: loanee.loaneeId, entityType: 'loanee' })
            .sort({ generatedAt: -1 })

        if (latest && latest.dataHash === currentHash) {
            const url = await getPresignedUrl(latest.r2Key, 3600)
            return ok(res, {
                url,
                key:         latest.r2Key,
                loaneeId:    loanee.loaneeId,
                generatedAt: latest.generatedAt.toISOString(),
                cached:      true,
            })
        }

        // ── Generate new PDF ──────────────────────────────────────────────────
        const { buildStatementHtml } = require('../utils/statementHtml')
        const pdf = require('html-pdf')

        const html = buildStatementHtml(
            loanee.toObject(),
            loans.map(l => l.toObject()),
            repayments.map(r => r.toObject()),
        )

        const pdfBuffer = await new Promise((resolve, reject) => {
            pdf.create(html, {
                format:      'A4',
                orientation: 'portrait',
                border:      { top: '0mm', right: '0mm', bottom: '8mm', left: '0mm' },
                timeout:     30000,
            }).toBuffer((err, buffer) => err ? reject(err) : resolve(buffer))
        })

        const key = `lms/statements/${loanee.loaneeId}/statement-${Date.now()}.pdf`
        await uploadBuffer(key, pdfBuffer)

        await Statement.create({
            entityId:   loanee.loaneeId,
            entityType: 'loanee',
            r2Key:       key,
            dataHash:    currentHash,
            generatedAt: new Date(),
        })

        const url = await getPresignedUrl(key, 3600)
        ok(res, { url, key, loaneeId: loanee.loaneeId, generatedAt: new Date().toISOString(), cached: false })
    } catch (e) { fail(res, e.message, 500) }
}

async function generateLoanStatement(req, res) {
    try {
        const { id } = req.params
        const loan = await LmsLoan.findOne({ loanId: id }) ?? await LmsLoan.findById(id)
        if (!loan) return fail(res, 'Loan not found', 404)

        const loanee = await LmsLoanee.findOne({ loaneeId: loan.loaneeId })
        const repayments = await LmsRepayment.find({ loanId: loan.loanId }).sort({ paymentDate: 1 })

        // ── Deduplication ─────────────────────────────────────────────────────
        const currentHash = hashLoanStatementData(loan.toObject(), repayments.map(r => r.toObject()))

        const latest = await Statement
            .findOne({ entityId: loan.loanId, entityType: 'loan' })
            .sort({ generatedAt: -1 })

        if (latest && latest.dataHash === currentHash) {
            const url = await getPresignedUrl(latest.r2Key, 3600)
            return ok(res, {
                url,
                key:         latest.r2Key,
                loanId:      loan.loanId,
                generatedAt: latest.generatedAt.toISOString(),
                cached:      true,
            })
        }

        // ── Generate new PDF ──────────────────────────────────────────────────
        const { buildLoanStatementHtml } = require('../utils/loanStatementHtml')
        const pdf = require('html-pdf')

        const html = buildLoanStatementHtml(
            loan.toObject(),
            loanee ? loanee.toObject() : null,
            repayments.map(r => r.toObject()),
        )

        const pdfBuffer = await new Promise((resolve, reject) => {
            pdf.create(html, {
                format:      'A4',
                orientation: 'portrait',
                border:      { top: '0mm', right: '0mm', bottom: '8mm', left: '0mm' },
                timeout:     30000,
            }).toBuffer((err, buffer) => err ? reject(err) : resolve(buffer))
        })

        const key = `lms/statements/${loan.loaneeId}/${loan.loanId}-${Date.now()}.pdf`
        await uploadBuffer(key, pdfBuffer)

        await Statement.create({
            entityId:    loan.loanId,
            entityType:  'loan',
            r2Key:       key,
            dataHash:    currentHash,
            generatedAt: new Date(),
        })

        const url = await getPresignedUrl(key, 3600)
        ok(res, { url, key, loanId: loan.loanId, generatedAt: new Date().toISOString(), cached: false })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── ON-DEMAND PORTFOLIO STATEMENTS ───────────────────────────────────────────

/**
 * POST /investors/:id/portfolio-statement
 * Generates (or retrieves cached) investor portfolio PDF and returns a 7-day presigned URL.
 * Optionally sends an email if send=true is passed in the body.
 */
async function generateInvestorStatement(req, res) {
    try {
        const { id } = req.params
        const { send = false } = req.body || {}

        const {
            buildAndCacheInvestorPortfolio,
            sendInvestorPortfolioEmail,
        } = require('../services/portfolioEmailService')

        const periodLabel = new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

        if (send) {
            await sendInvestorPortfolioEmail(id, { periodLabel })
        }

        const { url, investor } = await buildAndCacheInvestorPortfolio(id, periodLabel)
        ok(res, { url, investorId: investor.investorId, fullName: investor.fullName, generatedAt: new Date().toISOString() })
    } catch (e) { fail(res, e.message, 500) }
}

/**
 * POST /consultants/:id/portfolio-statement
 * Generates (or retrieves cached) consultant portfolio PDF and returns a 7-day presigned URL.
 * Optionally sends an email if send=true is passed in the body.
 */
async function generateConsultantStatement(req, res) {
    try {
        const { id } = req.params
        const { send = false } = req.body || {}

        const {
            buildAndCacheConsultantPortfolio,
            sendConsultantPortfolioEmail,
        } = require('../services/portfolioEmailService')

        const periodLabel = new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

        if (send) {
            await sendConsultantPortfolioEmail(id, { periodLabel })
        }

        const { url, consultant } = await buildAndCacheConsultantPortfolio(id, periodLabel)
        ok(res, { url, consultantId: consultant.consultantId, fullName: consultant.fullName, generatedAt: new Date().toISOString() })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── REVERSAL PREVIEW ENDPOINTS ───────────────────────────────────────────────

/**
 * GET /repayments/:id/reversal-preview
 * Shows exactly what will happen if this repayment is reversed, without executing it.
 */
async function getRepaymentReversalPreview(req, res) {
    try {
        const { id } = req.params

        const repayment = await LmsRepayment.findOne({ repaymentId: id })
                       ?? await LmsRepayment.findById(id)
        if (!repayment) return fail(res, 'Repayment not found', 404)
        if (repayment.reversed) return fail(res, 'This repayment has already been reversed')

        const loan = await LmsLoan.findOne({ loanId: repayment.loanId })
        if (!loan) return fail(res, 'Associated loan not found', 404)

        const loanBalanceBefore = parseFloat(loan.balanceDue.toFixed(2))
        const loanBalanceAfter  = parseFloat((loan.balanceDue + repayment.amount).toFixed(2))

        // Determine if loan would reopen
        const wasReopenedFrom = loan.status === 'Paid Off' ? 'Paid Off' : null
        const loanStatusBefore = loan.status
        // Simulate new status: if Paid Off restore it to active/overdue
        const loanStatusAfter  = loan.status === 'Paid Off'
            ? computeLoanStatus({ ...loan.toObject(), balanceDue: loanBalanceAfter, totalRepaid: Math.max(0, loan.totalRepaid - repayment.amount) })
            : loan.status

        // Commission impact
        const commission = await Commission.findOne({ loanId: loan.loanId }).lean()
        let commissionImpact = null
        if (commission) {
            const triggeredPayouts = commission.payouts.filter((p) => p.repaymentId === repayment.repaymentId)
            const undoAmount = triggeredPayouts.reduce((s, p) => s + p.amount, 0)
            if (undoAmount > 0) {
                const newPaidAmount = parseFloat(Math.max(0, commission.paidAmount - undoAmount).toFixed(2))
                let newStatus = commission.status
                if (commission.status === 'paid' && newPaidAmount < commission.totalCommission) {
                    newStatus = newPaidAmount > 0 ? 'partial' : 'pending'
                }
                commissionImpact = {
                    commissionId:      commission.commissionId,
                    consultantName:    commission.consultantName,
                    consultantId:      commission.consultantId,
                    totalCommission:   commission.totalCommission,
                    paidAmountBefore:  commission.paidAmount,
                    paidAmountAfter:   newPaidAmount,
                    undoAmount,
                    statusBefore:      commission.status,
                    statusAfter:       newStatus,
                    payoutsRevoked:    triggeredPayouts,
                }
            }
        }

        ok(res, {
            repayment: {
                repaymentId:   repayment.repaymentId,
                amount:        repayment.amount,
                paymentDate:   repayment.paymentDate,
                paymentMethod: repayment.paymentMethod,
            },
            loan: {
                loanId:          loan.loanId,
                borrowerName:    loan.borrowerName,
                balanceBefore:   loanBalanceBefore,
                balanceAfter:    loanBalanceAfter,
                statusBefore:    loanStatusBefore,
                statusAfter:     loanStatusAfter,
                willReopen:      wasReopenedFrom === 'Paid Off',
            },
            commissionImpact,
            summary: [
                `Repayment of BWP ${repayment.amount.toFixed(2)} will be reversed`,
                `Loan ${loan.loanId} balance: BWP ${loanBalanceBefore.toFixed(2)} → BWP ${loanBalanceAfter.toFixed(2)}`,
                wasReopenedFrom ? `Loan status: Paid Off → ${loanStatusAfter} (loan will reopen)` : null,
                commissionImpact ? `Commission to ${commissionImpact.consultantName}: BWP ${commissionImpact.paidAmountBefore.toFixed(2)} paid → BWP ${commissionImpact.paidAmountAfter.toFixed(2)} (BWP ${commissionImpact.undoAmount.toFixed(2)} revoked)` : null,
                commissionImpact && commissionImpact.statusBefore !== commissionImpact.statusAfter ? `Commission status: ${commissionImpact.statusBefore} → ${commissionImpact.statusAfter}` : null,
            ].filter(Boolean),
        })
    } catch (e) { fail(res, e.message, 500) }
}

/**
 * GET /incoming-funds/:id/reversal-preview
 * Shows exactly what will happen if this fund is reversed, without executing it.
 */
async function getFundReversalPreview(req, res) {
    try {
        const { id } = req.params

        const fund = await IncomingFund.findOne({ fundId: id })
                  ?? await IncomingFund.findById(id)
        if (!fund) return fail(res, 'Fund not found', 404)
        if (fund.reversed) return fail(res, 'This fund has already been reversed')

        // Current available capital
        const [inAgg, outAgg, repAgg] = await Promise.all([
            IncomingFund.aggregate([
                { $match: { reversed: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$amount' } } },
            ]),
            LmsLoan.aggregate([
                { $match: { voided: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$principal' } } },
            ]),
            LmsRepayment.aggregate([
                { $match: { reversed: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$amount' } } },
            ]),
        ])
        const totalIn       = inAgg[0]?.total  || 0
        const totalDeployed = outAgg[0]?.total  || 0
        const totalRepaid   = repAgg[0]?.total  || 0
        const capitalBefore = parseFloat((totalIn - totalDeployed + totalRepaid).toFixed(2))
        const capitalAfter  = parseFloat((capitalBefore - fund.amount).toFixed(2))

        ok(res, {
            fund: {
                fundId:       fund.fundId,
                amount:       fund.amount,
                investorName: fund.investorName,
                investorId:   fund.investorId,
                date:         fund.date,
                description:  fund.description,
            },
            capital: {
                before:       capitalBefore,
                after:        capitalAfter,
                willGoNegative: capitalAfter < 0,
            },
            summary: [
                `Fund of BWP ${fund.amount.toFixed(2)} from ${fund.investorName} will be reversed`,
                `Available capital: BWP ${capitalBefore.toFixed(2)} → BWP ${capitalAfter.toFixed(2)}`,
                capitalAfter < 0 ? `⚠️ Capital will go negative by BWP ${Math.abs(capitalAfter).toFixed(2)}` : null,
            ].filter(Boolean),
        })
    } catch (e) { fail(res, e.message, 500) }
}

/**
 * GET /loans/:id/void-preview
 * Shows exactly what will happen if this loan is voided, without executing it.
 */
async function getLoanVoidPreview(req, res) {
    try {
        const { id } = req.params

        const loan = await LmsLoan.findById(id)
                  ?? await LmsLoan.findOne({ loanId: id })
        if (!loan)       return fail(res, 'Loan not found', 404)
        if (loan.voided) return fail(res, 'This loan has already been voided')

        // Check for blocking active repayments
        const activeRepayments = await LmsRepayment.find({
            loanId:   loan.loanId,
            reversed: { $ne: true },
        }).lean()

        const isBlocked = activeRepayments.length > 0

        // Commission impact
        const commission = await Commission.findOne({ loanId: loan.loanId }).lean()
        let commissionImpact = null
        if (commission && commission.status !== 'forfeited') {
            commissionImpact = {
                commissionId:    commission.commissionId,
                consultantName:  commission.consultantName,
                consultantId:    commission.consultantId,
                totalCommission: commission.totalCommission,
                paidAmount:      commission.paidAmount,
                statusBefore:    commission.status,
                statusAfter:     'forfeited',
            }
        }

        // Capital impact: principal returns to available pool
        const [inAgg, outAgg, repAgg] = await Promise.all([
            IncomingFund.aggregate([
                { $match: { reversed: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$amount' } } },
            ]),
            LmsLoan.aggregate([
                { $match: { voided: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$principal' } } },
            ]),
            LmsRepayment.aggregate([
                { $match: { reversed: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$amount' } } },
            ]),
        ])
        const totalIn       = inAgg[0]?.total  || 0
        const totalDeployed = outAgg[0]?.total  || 0
        const totalRepaid   = repAgg[0]?.total  || 0
        const capitalBefore = parseFloat((totalIn - totalDeployed + totalRepaid).toFixed(2))
        const capitalAfter  = parseFloat((capitalBefore + loan.principal).toFixed(2))

        ok(res, {
            loan: {
                loanId:        loan.loanId,
                borrowerName:  loan.borrowerName,
                principal:     loan.principal,
                status:        loan.status,
                issueDate:     loan.issueDate,
                dueDate:       loan.dueDate,
                balanceDue:    loan.balanceDue,
            },
            isBlocked,
            blockingReason: isBlocked
                ? `Cannot void: ${activeRepayments.length} active repayment(s) exist. Reverse all repayments first.`
                : null,
            activeRepayments: isBlocked ? activeRepayments.map((r) => ({
                repaymentId: r.repaymentId,
                amount:      r.amount,
                paymentDate: r.paymentDate,
            })) : [],
            capital: {
                before:      capitalBefore,
                after:       capitalAfter,
                principalRestored: loan.principal,
            },
            commissionImpact,
            summary: [
                isBlocked
                    ? `❌ Blocked: ${activeRepayments.length} active repayment(s) must be reversed first`
                    : `Loan ${loan.loanId} for BWP ${loan.principal.toFixed(2)} (${loan.borrowerName}) will be voided`,
                !isBlocked ? `Available capital: BWP ${capitalBefore.toFixed(2)} → BWP ${capitalAfter.toFixed(2)} (BWP ${loan.principal.toFixed(2)} returned to pool)` : null,
                commissionImpact ? `Commission to ${commissionImpact.consultantName}: BWP ${commissionImpact.totalCommission.toFixed(2)} total (BWP ${commissionImpact.paidAmount.toFixed(2)} paid) will be forfeited` : null,
                commissionImpact ? `Commission status: ${commissionImpact.statusBefore} → forfeited` : null,
            ].filter(Boolean),
        })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── DASHBOARD TRENDS ──────────────────────────────────────────────────────

async function getDashboardTrends(req, res) {
    try {
        const now   = new Date()
        const year  = now.getFullYear()
        const start = new Date(year, 0, 1)  // Jan 1 of current year
        const end   = now                   // cap at today — no future month data

        const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

        const [loanAgg, repayAgg, fundAgg] = await Promise.all([
            LmsLoan.aggregate([
                { $match: { voided: { $ne: true }, issueDate: { $gte: start, $lte: end } } },
                { $group: {
                    _id:       { month: { $month: '$issueDate' } },
                    principal: { $sum: '$principal' },
                    interest:  { $sum: '$interestAccrued' },
                    count:     { $sum: 1 },
                }},
            ]),
            LmsRepayment.aggregate([
                { $match: { reversed: { $ne: true }, paymentDate: { $gte: start, $lte: end } } },
                { $group: {
                    _id:    { month: { $month: '$paymentDate' } },
                    amount: { $sum: '$amount' },
                    count:  { $sum: 1 },
                }},
            ]),
            IncomingFund.aggregate([
                { $match: { reversed: { $ne: true }, date: { $gte: start, $lte: end } } },
                { $group: {
                    _id:    { month: { $month: '$date' } },
                    amount: { $sum: '$amount' },
                }},
            ]),
        ])

        // MongoDB $month is 1-based; map to 0-based index for array position
        const loanMap  = Object.fromEntries(loanAgg.map(r  => [r._id.month, r]))
        const repayMap = Object.fromEntries(repayAgg.map(r => [r._id.month, r]))
        const fundMap  = Object.fromEntries(fundAgg.map(r  => [r._id.month, r]))

        ok(res, {
            labels:          MONTHS,
            loans:           MONTHS.map((_, i) => loanMap[i + 1]?.principal || 0),
            interest:        MONTHS.map((_, i) => loanMap[i + 1]?.interest  || 0),
            repayments:      MONTHS.map((_, i) => repayMap[i + 1]?.amount   || 0),
            injections:      MONTHS.map((_, i) => fundMap[i + 1]?.amount    || 0),
            loanCounts:      MONTHS.map((_, i) => loanMap[i + 1]?.count  || 0),
            repaymentCounts: MONTHS.map((_, i) => repayMap[i + 1]?.count || 0),
        })
    } catch (e) { fail(res, e.message, 500) }
}

// ─── DASHBOARD PROJECTIONS ─────────────────────────────────────────────────

async function getDashboardProjections(req, res) {
    try {
        const now          = new Date()
        const year         = now.getFullYear()
        const currentMonth = now.getMonth() + 1  // 1-based
        const start        = new Date(year, 0, 1)
        const MONTHS       = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

        // Historical interest grouped by loan issue month (Jan → currentMonth)
        const [loanAgg, fundAgg, repayAgg] = await Promise.all([
            LmsLoan.aggregate([
                { $match: { voided: { $ne: true }, issueDate: { $gte: start, $lte: now } } },
                { $group: {
                    _id:      { month: { $month: '$issueDate' } },
                    interest: { $sum: '$interestAccrued' },
                }},
            ]),
            IncomingFund.aggregate([
                { $match: { reversed: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$amount' } } },
            ]),
            LmsRepayment.aggregate([
                { $match: { reversed: { $ne: true } } },
                { $group: { _id: null, total: { $sum: '$amount' } } },
            ]),
        ])

        // Active loans for projection
        const activeLoans = await LmsLoan.find({
            status: { $in: ['Active', 'Overdue'] },
            voided: { $ne: true },
        }).lean()

        const totalCapital      = fundAgg[0]?.total  || 0
        const totalRepaid       = repayAgg[0]?.total  || 0
        const totalPrincipalOut = activeLoans.reduce((s, l) => s + l.principal,  0)
        const totalBalanceDue   = activeLoans.reduce((s, l) => s + l.balanceDue, 0)
        const cashBalance       = parseFloat((totalCapital - totalPrincipalOut + totalRepaid).toFixed(2))
        const currentExpected   = parseFloat((cashBalance + totalBalanceDue).toFixed(2))

        // Monthly interest projection: each active loan accrues interestRate × balanceDue per cycle
        const perMonthInterest  = parseFloat(
            activeLoans.reduce((s, l) => s + l.balanceDue * (l.interestRate || 0.3), 0).toFixed(2)
        )

        const interestMap = Object.fromEntries(loanAgg.map(r => [r._id.month, r.interest]))

        // Interest: actual for past months, projected (constant) for future months
        const interest = MONTHS.map((_, i) => {
            const m = i + 1
            return m <= currentMonth ? (interestMap[m] || 0) : parseFloat(perMonthInterest.toFixed(2))
        })

        // Expected total: null for months before current (no historical tracking),
        // then grows by perMonthInterest each projected month
        const expectedTotal = MONTHS.map((_, i) => {
            const monthsAhead = i + 1 - currentMonth
            if (monthsAhead < 0) return null
            return parseFloat((currentExpected + monthsAhead * perMonthInterest).toFixed(2))
        })

        ok(res, {
            labels:          MONTHS,
            interest,
            expectedTotal,
            forecastCount:   12 - currentMonth,
            perMonthInterest,
            currentExpected,
        })
    } catch (e) { fail(res, e.message, 500) }
}

module.exports = {
    getInvestors, createInvestor, getInvestor, updateInvestor, deleteInvestor,
    getLoanees, createLoanee, getLoanee, updateLoanee, deleteLoanee,
    getAvailableCapital,
    getLoans, createLoan, getLoan, updateLoan, recordRepayment, getLoanSchedule, matureLoan,
    getIncomingFunds, createIncomingFund, getIncomingFund, updateIncomingFund, deleteIncomingFund,
    getRepayments,
    getDashboard,
    getDashboardTrends,
    getDashboardProjections,
    getTransactionLog,
    generateLoaneeStatement,
    generateLoanStatement,
    getRepaymentReceipt,
    reverseRepayment,
    reverseFund,
    voidLoan,
    getReversals,
    generateInvestorStatement,
    generateConsultantStatement,
    getRepaymentReversalPreview,
    getFundReversalPreview,
    getLoanVoidPreview,
}
