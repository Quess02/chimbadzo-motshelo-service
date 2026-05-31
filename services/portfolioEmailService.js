'use strict'

const Investor     = require('../model/Investor')
const Consultant   = require('../model/Consultant')
const IncomingFund = require('../model/IncomingFund')
const LmsLoan      = require('../model/LmsLoan')
const LmsRepayment = require('../model/LmsRepayment')
const Commission   = require('../model/Commission')
const Statement    = require('../model/statement.model')
const crypto       = require('crypto')

const { post }                          = require('./commonClient')
const { uploadBuffer, getPresignedUrl } = require('./storageClient')

// ─── PDF helpers ─────────────────────────────────────────────────────────────

function generatePdf(html) {
    const pdf = require('html-pdf')
    return new Promise((resolve, reject) => {
        pdf.create(html, {
            format:      'A4',
            orientation: 'portrait',
            border:      { top: '0mm', right: '0mm', bottom: '8mm', left: '0mm' },
            timeout:     60000,
        }).toBuffer((err, buf) => err ? reject(err) : resolve(buf))
    })
}

function hashBuffer(data) {
    return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex')
}

// ─── Investor portfolio ───────────────────────────────────────────────────────

/**
 * Builds investor portfolio data, generates/caches PDF, uploads to R2, returns presigned URL.
 * @param  {string} investorId
 * @param  {string} [periodLabel]
 * @returns {Promise<{ url: string, investor: object, r2Key: string }>}
 */
async function buildAndCacheInvestorPortfolio(investorId, periodLabel) {
    const { buildInvestorPortfolioHtml } = require('../utils/investorPortfolioHtml')

    const investor = await Investor.findOne({ investorId }).lean()
    if (!investor) throw new Error(`Investor ${investorId} not found`)

    const [loans, funds] = await Promise.all([
        LmsLoan.find({ investorId, voided: { $ne: true } }).sort({ issueDate: 1 }).lean(),
        IncomingFund.find({ investorId, reversed: { $ne: true } }).sort({ date: 1 }).lean(),
    ])

    const loanIds = loans.map(l => l.loanId)
    const repayments = loanIds.length
        ? await LmsRepayment.find({ loanId: { $in: loanIds }, reversed: { $ne: true } }).sort({ paymentDate: 1 }).lean()
        : []

    // Deduplication hash — covers balances, repayments, funds
    const dataHash = hashBuffer({
        loans: loans.map(l => ({ loanId: l.loanId, balanceDue: l.balanceDue, totalRepaid: l.totalRepaid, status: l.status, interestAccrued: l.interestAccrued })),
        funds: funds.map(f => ({ fundId: f.fundId, amount: f.amount })),
        repayments: repayments.map(r => ({ repaymentId: r.repaymentId, amount: r.amount })),
    })

    const existing = await Statement
        .findOne({ entityId: investorId, entityType: 'investor' })
        .sort({ generatedAt: -1 })

    let r2Key
    if (existing?.dataHash === dataHash) {
        r2Key = existing.r2Key
    } else {
        const html = buildInvestorPortfolioHtml(investor, loans, funds, repayments, periodLabel)
        const pdfBuffer = await generatePdf(html)
        r2Key = `lms/portfolio/investor/${investorId}-${Date.now()}.pdf`
        await uploadBuffer(r2Key, pdfBuffer)
        await Statement.create({ entityId: investorId, entityType: 'investor', r2Key, dataHash, generatedAt: new Date() })
    }

    const url = await getPresignedUrl(r2Key, 7 * 24 * 3600)
    return { url, investor, r2Key }
}

/**
 * Send investor portfolio email.
 * Silently skips if investor has no email.
 *
 * @param {string} investorId
 * @param {object} [options]   - { subject, bodyNote, periodLabel }
 */
async function sendInvestorPortfolioEmail(investorId, options = {}) {
    try {
        const { url, investor } = await buildAndCacheInvestorPortfolio(investorId, options.periodLabel)

        if (!investor.email) {
            console.log(`[portfolio-email] Investor ${investorId} has no email — skipping`)
            return
        }

        const subject  = options.subject  || `Your Mugariro Investment Portfolio Statement`
        const bodyNote = options.bodyNote || `Please find your latest investor portfolio statement below. It includes a summary of all capital injections, active loans and repayments received to date.`

        const html = `
<p>Dear ${investor.fullName},</p>
<p>${bodyNote}</p>
<table style="margin:20px 0;border-collapse:collapse;font-size:14px;">
  <tr><td style="color:#6b7280;padding:4px 12px 4px 0;">Investor ID</td><td style="font-weight:700;color:#1e3a8a;">${investor.investorId}</td></tr>
  <tr><td style="color:#6b7280;padding:4px 12px 4px 0;">Statement Date</td><td>${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })}</td></tr>
</table>
<p>
  <a href="${url}" style="display:inline-block;background:#1e3a8a;color:#fff;padding:10px 24px;border-radius:6px;text-decoration:none;font-weight:700;">
    Download Portfolio Statement
  </a>
</p>
<p style="font-size:12px;color:#9ca3af;">This link expires in 7 days.</p>`

        await post('/internal/email/send', { to: investor.email, subject, html })
        console.log(`[portfolio-email] Investor statement sent to ${investor.email} (${investorId})`)
    } catch (err) {
        console.error(`[portfolio-email] Investor ${investorId} failed:`, err.message)
    }
}

// ─── Consultant portfolio ─────────────────────────────────────────────────────

/**
 * Builds consultant portfolio data, generates/caches PDF, uploads to R2, returns presigned URL.
 */
async function buildAndCacheConsultantPortfolio(consultantId, periodLabel) {
    const { buildConsultantPortfolioHtml } = require('../utils/consultantPortfolioHtml')

    const consultant = await Consultant.findOne({ consultantId }).lean()
    if (!consultant) throw new Error(`Consultant ${consultantId} not found`)

    const [loans, commissions] = await Promise.all([
        LmsLoan.find({ consultantId, voided: { $ne: true } }).sort({ issueDate: 1 }).lean(),
        Commission.find({ consultantId }).sort({ createdAt: 1 }).lean(),
    ])

    const dataHash = hashBuffer({
        loans: loans.map(l => ({ loanId: l.loanId, status: l.status, principal: l.principal })),
        commissions: commissions.map(c => ({ commissionId: c.commissionId, paidAmount: c.paidAmount, status: c.status })),
    })

    const existing = await Statement
        .findOne({ entityId: consultantId, entityType: 'consultant' })
        .sort({ generatedAt: -1 })

    let r2Key
    if (existing?.dataHash === dataHash) {
        r2Key = existing.r2Key
    } else {
        const html = buildConsultantPortfolioHtml(consultant, loans, commissions, periodLabel)
        const pdfBuffer = await generatePdf(html)
        r2Key = `lms/portfolio/consultant/${consultantId}-${Date.now()}.pdf`
        await uploadBuffer(r2Key, pdfBuffer)
        await Statement.create({ entityId: consultantId, entityType: 'consultant', r2Key, dataHash, generatedAt: new Date() })
    }

    const url = await getPresignedUrl(r2Key, 7 * 24 * 3600)
    return { url, consultant, r2Key }
}

/**
 * Send consultant portfolio email.
 * Silently skips if consultant has no email.
 *
 * @param {string} consultantId
 * @param {object} [options]   - { subject, bodyNote, periodLabel }
 */
async function sendConsultantPortfolioEmail(consultantId, options = {}) {
    try {
        const { url, consultant } = await buildAndCacheConsultantPortfolio(consultantId, options.periodLabel)

        if (!consultant.email) {
            console.log(`[portfolio-email] Consultant ${consultantId} has no email — skipping`)
            return
        }

        const subject  = options.subject  || `Your Mugariro Consultant Portfolio Statement`
        const bodyNote = options.bodyNote || `Please find your latest consultant portfolio statement below. It includes a breakdown of all loans you have referred, your commission earnings and payout history.`

        const html = `
<p>Dear ${consultant.fullName},</p>
<p>${bodyNote}</p>
<table style="margin:20px 0;border-collapse:collapse;font-size:14px;">
  <tr><td style="color:#6b7280;padding:4px 12px 4px 0;">Consultant ID</td><td style="font-weight:700;color:#4c1d95;">${consultant.consultantId}</td></tr>
  <tr><td style="color:#6b7280;padding:4px 12px 4px 0;">Statement Date</td><td>${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })}</td></tr>
</table>
<p>
  <a href="${url}" style="display:inline-block;background:#4c1d95;color:#fff;padding:10px 24px;border-radius:6px;text-decoration:none;font-weight:700;">
    Download Portfolio Statement
  </a>
</p>
<p style="font-size:12px;color:#9ca3af;">This link expires in 7 days.</p>`

        await post('/internal/email/send', { to: consultant.email, subject, html })
        console.log(`[portfolio-email] Consultant statement sent to ${consultant.email} (${consultantId})`)
    } catch (err) {
        console.error(`[portfolio-email] Consultant ${consultantId} failed:`, err.message)
    }
}

module.exports = {
    buildAndCacheInvestorPortfolio,
    sendInvestorPortfolioEmail,
    buildAndCacheConsultantPortfolio,
    sendConsultantPortfolioEmail,
}
