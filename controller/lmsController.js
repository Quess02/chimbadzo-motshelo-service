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
        const investors = await Investor.find().sort({ createdAt: -1 })
        ok(res, investors)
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
        const { page = 1, limit = 100, status, search = '' } = req.query
        const filter = {}
        if (status && status !== 'All') filter.status = status
        if (search) {
            filter.$or = [
                { borrowerName: { $regex: search, $options: 'i' } },
                { loanId: { $regex: search, $options: 'i' } },
            ]
        }
        const loans = await LmsLoan.paginate(filter, {
            page: Number(page),
            limit: Number(limit),
            sort: { createdAt: -1 },
        })
        // Refresh daysOut + status — skip Paid Off loans (immutable)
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

        // Available cash = total incoming funds − all principals issued + all repayments received
        const [inAgg, outAgg, repAgg] = await Promise.all([
            IncomingFund.aggregate([{ $group: { _id: null, total: { $sum: '$amount' } } }]),
            LmsLoan.aggregate([{ $group: { _id: null, total: { $sum: '$principal' } } }]),
            LmsRepayment.aggregate([{ $group: { _id: null, total: { $sum: '$amount' } } }]),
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

        // Background: commission + email (non-blocking)
        setImmediate(async () => {
            // Commission
            await processImmediateCommission(loan.toObject(), config)

            // Statement email
            try {
                const { sendLoanStatementEmail } = require('../services/loanStatementEmailService')
                await sendLoanStatementEmail(
                    loan.toObject(),
                    `Your Loan Has Been Issued — Statement Enclosed (${loan.loanId})`,
                    `A loan of <strong>BWP ${Number(principal).toFixed(2)}</strong> has been issued to your account. Your first statement is attached below.`,
                )
            } catch (err) {
                console.error(`[createLoan] Statement email failed for ${loan.loanId}:`, err.message)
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
        const { loanId } = req.query
        const filter = loanId ? { loanId } : {}
        const reversals = await LmsReversal.find(filter).sort({ createdAt: -1 })
        ok(res, reversals)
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
                const { uploadBuffer, getPresignedUrl } = require('../utils/r2')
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

        const { getPresignedUrl, uploadBuffer } = require('../utils/r2')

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
        const funds = await IncomingFund.find().sort({ date: -1 })
        ok(res, funds)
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
        const { loanId } = req.query
        const filter = loanId ? { loanId } : {}
        const repayments = await LmsRepayment.find(filter).sort({ paymentDate: -1 })
        ok(res, repayments)
    } catch (e) { fail(res, e.message, 500) }
}

// ─── DASHBOARD ─────────────────────────────────────────────────────────────

async function getDashboard(req, res) {
    try {
        const [loans, funds, repayments] = await Promise.all([
            LmsLoan.find(),
            IncomingFund.find(),
            LmsRepayment.find(),
        ])

        // Recompute live daysOut + status — skip Paid Off loans
        const liveLoans = loans.map((l) => enrichLoan(l.toObject()))

        const totalCapital = funds.reduce((s, f) => s + f.amount, 0)
        const totalRepaid = repayments.reduce((s, r) => s + r.amount, 0)
        const totalPrincipalLoaned = liveLoans.reduce((s, l) => s + l.principal, 0)
        const totalInterestAccrued = liveLoans.reduce((s, l) => s + l.interestAccrued, 0)
        const totalBalanceDue = liveLoans
            .filter((l) => l.status !== 'Paid Off')
            .reduce((s, l) => s + l.balanceDue, 0)
        const activeCount = liveLoans.filter((l) => l.status !== 'Paid Off').length
        const cashBalance = parseFloat((totalCapital - totalPrincipalLoaned + totalRepaid).toFixed(2))

        const statusBreakdown = {
            Active: liveLoans.filter((l) => l.status === 'Active').length,
            Overdue: liveLoans.filter((l) => l.status === 'Overdue').length,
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
        const [inAgg, outAgg, repAgg] = await Promise.all([
            IncomingFund.aggregate([{ $group: { _id: null, total: { $sum: '$amount' } } }]),
            LmsLoan.aggregate([{ $group: { _id: null, total: { $sum: '$principal' } } }]),
            LmsRepayment.aggregate([{ $group: { _id: null, total: { $sum: '$amount' } } }]),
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
        const [funds, repayments, loans] = await Promise.all([
            IncomingFund.find().sort({ date: 1 }),
            LmsRepayment.find().sort({ paymentDate: 1 }),
            LmsLoan.find().sort({ issueDate: 1 }),
        ])

        const entries = []

        funds.forEach((f) => entries.push({
            date: f.date, type: 'Incoming Fund',
            description: f.description, reference: f.investorName,
            amount: f.amount, effect: f.amount,
        }))

        loans.forEach((l) => entries.push({
            date: l.issueDate, type: 'Loan Issued',
            description: `Loan issued — ${l.borrowerName}`, reference: l.loanId,
            amount: l.principal, effect: -l.principal,
        }))

        repayments.forEach((r) => entries.push({
            date: r.paymentDate, type: 'Repayment',
            description: `Repayment — ${r.borrowerName}`, reference: r.loanId,
            amount: r.amount, effect: r.amount,
        }))

        entries.sort((a, b) => new Date(a.date) - new Date(b.date))

        let balance = 0
        const withBalance = entries.map((e) => {
            balance = parseFloat((balance + e.effect).toFixed(2))
            return { ...e, cumulativeBalance: balance }
        })

        ok(res, withBalance.reverse())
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

        const { getPresignedUrl, uploadBuffer } = require('../utils/r2')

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

        const { getPresignedUrl, uploadBuffer } = require('../utils/r2')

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

module.exports = {
    getInvestors, createInvestor, getInvestor, updateInvestor, deleteInvestor,
    getLoanees, createLoanee, getLoanee, updateLoanee, deleteLoanee,
    getAvailableCapital,
    getLoans, createLoan, getLoan, updateLoan, recordRepayment, getLoanSchedule, matureLoan,
    getIncomingFunds, createIncomingFund, getIncomingFund, updateIncomingFund, deleteIncomingFund,
    getRepayments,
    getDashboard,
    getTransactionLog,
    generateLoaneeStatement,
    generateLoanStatement,
    getRepaymentReceipt,
    reverseRepayment,
    getReversals,
}
