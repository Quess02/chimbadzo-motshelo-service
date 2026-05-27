'use strict'

const LmsLoanee  = require('../model/LmsLoanee')
const LmsRepayment = require('../model/LmsRepayment')
const Statement  = require('../model/statement.model')
const { hashLoanStatementData } = require('../utils/statementHash')
const { post } = require('./commonClient')

/**
 * Generate (or reuse cached) a loan statement PDF and email the download link
 * to the loanee. Silently skips if the loanee has no email address.
 *
 * @param {object} loan     - Plain loan object (loan.toObject() or plain doc)
 * @param {string} subject  - Email subject line
 * @param {string} bodyNote - Short paragraph explaining why this is being sent
 */
async function sendLoanStatementEmail(loan, subject, bodyNote) {
    const loanee = await LmsLoanee.findOne({ loaneeId: loan.loaneeId })
    if (!loanee?.email) return

    const repayments = await LmsRepayment
        .find({ loanId: loan.loanId })
        .sort({ paymentDate: 1 })
        .lean()

    const { getPresignedUrl, uploadBuffer } = require('../utils/r2')
    const currentHash = hashLoanStatementData(loan, repayments)

    let r2Key
    const existing = await Statement
        .findOne({ entityId: loan.loanId, entityType: 'loan' })
        .sort({ generatedAt: -1 })

    if (existing?.dataHash === currentHash) {
        r2Key = existing.r2Key
    } else {
        const { buildLoanStatementHtml } = require('../utils/loanStatementHtml')
        const pdf = require('html-pdf')

        const html = buildLoanStatementHtml(loan, loanee.toObject(), repayments)
        const pdfBuffer = await new Promise((resolve, reject) => {
            pdf.create(html, {
                format:      'A4',
                orientation: 'portrait',
                border:      { top: '0mm', right: '0mm', bottom: '8mm', left: '0mm' },
                timeout:     30000,
            }).toBuffer((err, buf) => err ? reject(err) : resolve(buf))
        })

        r2Key = `lms/statements/${loan.loaneeId}/${loan.loanId}-${Date.now()}.pdf`
        await uploadBuffer(r2Key, pdfBuffer)
        await Statement.create({
            entityId:    loan.loanId,
            entityType:  'loan',
            r2Key,
            dataHash:    currentHash,
            generatedAt: new Date(),
        })
    }

    // 7-day presigned URL so the borrower has time to download
    const url = await getPresignedUrl(r2Key, 7 * 24 * 3600)

    const html = `
<p>Dear ${loanee.fullName},</p>
<p>${bodyNote}</p>
<table style="margin:20px 0;border-collapse:collapse;font-size:14px;">
  <tr><td style="color:#6b7280;padding:4px 12px 4px 0;">Loan ID</td><td style="font-weight:700;">${loan.loanId}</td></tr>
  <tr><td style="color:#6b7280;padding:4px 12px 4px 0;">Principal</td><td>BWP ${Number(loan.principal).toFixed(2)}</td></tr>
  <tr><td style="color:#6b7280;padding:4px 12px 4px 0;">Balance Due</td><td style="font-weight:700;color:#dc2626;">BWP ${Number(loan.balanceDue || 0).toFixed(2)}</td></tr>
</table>
<p>
  <a href="${url}" style="display:inline-block;background:#14532d;color:#fff;padding:10px 24px;border-radius:6px;text-decoration:none;font-weight:700;">
    Download Loan Statement
  </a>
</p>
<p style="font-size:12px;color:#9ca3af;">This link expires in 7 days.</p>`

    await post('/internal/email/send', {
        to:      loanee.email,
        subject,
        html,
    })

    console.log(`[statement-email] Sent "${subject}" to ${loanee.email} for loan ${loan.loanId}`)
}

module.exports = { sendLoanStatementEmail }
