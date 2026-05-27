'use strict'

function fmtBWP(n) {
    return Number(n || 0).toLocaleString('en-BW', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function fmtDate(d) {
    if (!d) return '—'
    try {
        return new Date(d).toLocaleDateString('en-GB', {
            day: '2-digit', month: 'long', year: 'numeric',
            hour: '2-digit', minute: '2-digit',
        })
    } catch { return String(d) }
}

function buildReceiptHtml(repayment, loan) {
    const generatedStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
    const isSettled    = (repayment.balanceAfter ?? loan.balanceDue) <= 0

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  @page { margin: 0; }
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:Arial,sans-serif; color:#111827; background:#fff; font-size:12px; width:100%; }
  table { border-collapse:collapse; width:100%; }
</style>
</head>
<body>

<!-- Top accent -->
<div style="background:#16a34a;height:5px;"></div>

<!-- Header -->
<table cellpadding="0" cellspacing="0" style="border-bottom:1px solid #e5e7eb;">
<tr>
  <td style="padding:22px 28px 18px;vertical-align:top;">
    <div style="font-size:24px;font-weight:900;letter-spacing:3px;color:#14532d;">MUGARIRO</div>
    <div style="font-size:10px;color:#6b7280;margin-top:4px;">Plot No. 14146 Gaborone West, Botswana</div>
    <div style="font-size:10px;color:#6b7280;margin-top:2px;">Mobile: 77810155 &nbsp;/&nbsp; 72550240</div>
    <div style="font-size:10px;color:#6b7280;margin-top:2px;">quessmusik02@gmail.com</div>
  </td>
  <td style="padding:22px 28px 18px;text-align:right;vertical-align:top;">
    <div style="display:inline-block;background:#14532d;color:#fff;font-size:11px;font-weight:700;letter-spacing:1.5px;padding:6px 18px;border-radius:4px;text-transform:uppercase;">Official Receipt</div>
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-top:14px;">Receipt No.</div>
    <div style="font-size:12px;font-weight:700;font-family:monospace;color:#111827;margin-top:3px;">${repayment.repaymentId}</div>
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-top:8px;">Date</div>
    <div style="font-size:11px;font-weight:600;color:#111827;margin-top:3px;">${fmtDate(repayment.paymentDate)}</div>
  </td>
</tr>
</table>

<!-- Borrower + Loan info -->
<table cellpadding="0" cellspacing="0" style="border-bottom:1px solid #e5e7eb;">
<tr>
  <td style="padding:18px 28px;vertical-align:top;width:55%;">
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">Received From</div>
    <div style="font-size:17px;font-weight:700;color:#111827;">${repayment.borrowerName || loan.borrowerName}</div>
    <div style="font-size:10px;color:#6b7280;margin-top:4px;">Loanee ID: <strong style="color:#111827;">${repayment.loaneeId || loan.loaneeId}</strong></div>
  </td>
  <td style="padding:18px 28px;vertical-align:top;text-align:right;">
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">For Loan</div>
    <div style="font-size:14px;font-weight:700;font-family:monospace;color:#14532d;">${repayment.loanId}</div>
    <div style="font-size:10px;color:#6b7280;margin-top:4px;">Principal: <strong style="color:#111827;">BWP ${fmtBWP(loan.principal)}</strong></div>
  </td>
</tr>
</table>

<!-- Payment details -->
<div style="padding:20px 28px;background:#f9fafb;border-bottom:1px solid #e5e7eb;">
  <table cellpadding="0" cellspacing="0">
    <tr>
      <!-- Amount paid — large, prominent -->
      <td style="padding-right:24px;vertical-align:middle;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">Amount Paid</div>
        <div style="font-size:36px;font-weight:900;color:#166534;">BWP ${fmtBWP(repayment.amount)}</div>
      </td>
      <!-- Before / After -->
      <td style="vertical-align:top;padding-left:24px;border-left:1px solid #e5e7eb;">
        <div style="margin-bottom:10px;">
          <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Balance Before</div>
          <div style="font-size:13px;font-weight:700;color:#111827;margin-top:2px;">BWP ${fmtBWP(repayment.balanceBefore)}</div>
        </div>
        <div>
          <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Balance After</div>
          <div style="font-size:13px;font-weight:700;color:${isSettled ? '#166534' : '#dc2626'};margin-top:2px;">BWP ${fmtBWP(repayment.balanceAfter)}</div>
        </div>
      </td>
    </tr>
  </table>
</div>

<!-- Notes + settlement badge -->
<div style="padding:16px 28px;border-bottom:1px solid #e5e7eb;">
  <table cellpadding="0" cellspacing="0">
  <tr>
    <td style="vertical-align:middle;">
      ${repayment.notes
        ? `<div style="font-size:10px;color:#6b7280;"><strong>Notes:</strong> ${repayment.notes}</div>`
        : `<div style="font-size:10px;color:#d1d5db;">No additional notes</div>`}
    </td>
    <td style="text-align:right;vertical-align:middle;">
      ${isSettled
        ? `<span style="background:#dcfce7;color:#166534;padding:5px 16px;border-radius:12px;font-size:11px;font-weight:700;border:1px solid #bbf7d0;">&#10003; LOAN SETTLED</span>`
        : `<span style="background:#f3f4f6;color:#374151;padding:5px 16px;border-radius:12px;font-size:11px;font-weight:700;">PARTIAL PAYMENT</span>`}
    </td>
  </tr>
  </table>
</div>

<!-- Footer -->
<table cellpadding="0" cellspacing="0">
<tr>
  <td style="padding:12px 28px;font-size:9px;color:#9ca3af;">
    This is an official receipt. Please retain for your records.
  </td>
  <td style="padding:12px 28px;font-size:9px;color:#9ca3af;text-align:right;">
    Issued: ${generatedStr} &nbsp;·&nbsp; Mugariro &nbsp;·&nbsp; Confidential
  </td>
</tr>
</table>

</body>
</html>`
}

module.exports = { buildReceiptHtml }
