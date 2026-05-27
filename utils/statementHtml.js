'use strict'

function fmtBWP(n) {
    return Number(n || 0).toLocaleString('en-BW', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function fmtDate(d) {
    if (!d) return '—'
    try { return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) }
    catch { return String(d).split('T')[0] }
}

function statusColor(status) {
    if (status === 'Active') return { bg: '#dcfce7', text: '#166534' }
    if (status === 'Overdue') return { bg: '#fee2e2', text: '#dc2626' }
    return { bg: '#f3f4f6', text: '#6b7280' }
}

function buildStatementHtml(loanee, loans, repayments) {
    const generatedStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })

    const totalPrincipal  = loans.reduce((s, l) => s + (l.principal || 0), 0)
    const totalInterest   = loans.reduce((s, l) => s + (l.interestAccrued || 0), 0)
    const totalRepaid     = loans.reduce((s, l) => s + (l.totalRepaid || 0), 0)
    const totalBalance    = loans.reduce((s, l) => s + (l.balanceDue || 0), 0)
    const grossObligation = totalPrincipal + totalInterest
    const repayPct        = grossObligation > 0 ? ((totalRepaid / grossObligation) * 100).toFixed(1) : '0.0'

    const activeCount  = loans.filter(l => l.status === 'Active').length
    const overdueCount = loans.filter(l => l.status === 'Overdue').length
    const settledCount = loans.filter(l => l.status === 'Paid Off').length

    const loanRows = loans.map((l, i) => {
        const sc = statusColor(l.status)
        return `
        <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f9fafb'};page-break-inside:avoid;">
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-family:monospace;font-size:10px;color:#374151;">${l.loanId || l._id}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#374151;">${fmtDate(l.issueDate)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#374151;">${fmtDate(l.dueDate)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;color:#111827;font-weight:600;">BWP ${fmtBWP(l.principal)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;color:#92400e;">BWP ${fmtBWP(l.interestAccrued)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;color:#166534;">BWP ${fmtBWP(l.totalRepaid)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;font-weight:700;color:${l.balanceDue > 0 ? '#dc2626' : '#6b7280'};">${l.balanceDue > 0 ? 'BWP ' + fmtBWP(l.balanceDue) : '—'}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:center;">
                <span style="background:${sc.bg};color:${sc.text};padding:2px 8px;border-radius:10px;font-size:9px;font-weight:700;">${l.status}</span>
            </td>
        </tr>`
    }).join('')

    const repaymentRows = repayments.map((r, i) => `
        <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f9fafb'};page-break-inside:avoid;">
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;font-family:monospace;color:#374151;">${r.loanId || '—'}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#374151;">${fmtDate(r.paymentDate)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;color:#166534;font-weight:700;">BWP ${fmtBWP(r.amount)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#6b7280;">${r.notes || '—'}</td>
        </tr>`
    ).join('')

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:Arial,sans-serif; color:#111827; background:#fff; font-size:12px; }
  table { border-collapse:collapse; width:100%; }

  /* ── Pagination ── */
  @page { margin: 14mm 14mm 16mm 14mm; }
  thead { display:table-header-group; }
  tfoot { display:table-footer-group; }
  tr    { page-break-inside:avoid; }

  .section { page-break-inside:avoid; }
  .page-break { page-break-before:always; }

  /* Keep summary cards together */
  .cards-block { page-break-inside:avoid; }
</style>
</head>
<body>

<!-- ═══ HEADER ═══ -->
<div style="background:#16a34a;height:5px;"></div>

<table cellpadding="0" cellspacing="0" style="background:#fff;border-bottom:1px solid #e5e7eb;">
<tr>
  <td style="padding:22px 28px 20px;vertical-align:top;">
    <div style="font-size:26px;font-weight:900;letter-spacing:3px;color:#14532d;">MUGARIRO</div>
    <div style="font-size:10px;color:#6b7280;margin-top:5px;">Plot No. 14146 Gaborone West, Botswana</div>
    <div style="font-size:10px;color:#6b7280;margin-top:2px;">Mobile: 77810155 &nbsp;/&nbsp; 72550240</div>
    <div style="font-size:10px;color:#6b7280;margin-top:2px;">quessmusik02@gmail.com</div>
  </td>
  <td style="padding:22px 28px 20px;text-align:right;vertical-align:top;">
    <div style="display:inline-block;background:#14532d;color:#fff;font-size:11px;font-weight:700;letter-spacing:1.5px;padding:6px 18px;border-radius:4px;text-transform:uppercase;">Account Statement</div>
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-top:14px;">Generated</div>
    <div style="font-size:11px;font-weight:600;color:#111827;margin-top:3px;">${generatedStr}</div>
  </td>
</tr>
</table>

<!-- ═══ LOANEE INFO ═══ -->
<table cellpadding="0" cellspacing="0" style="border-bottom:1px solid #e5e7eb;">
<tr>
  <td style="padding:20px 28px;vertical-align:top;">
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-bottom:5px;">Account Holder</div>
    <div style="font-size:18px;font-weight:700;color:#111827;">${loanee.fullName}</div>
    ${loanee.cellNumber ? `<div style="font-size:11px;color:#4b5563;margin-top:4px;"><strong>Cell:</strong> ${loanee.cellNumber}</div>` : ''}
    ${loanee.email     ? `<div style="font-size:11px;color:#4b5563;margin-top:2px;"><strong>Email:</strong> ${loanee.email}</div>` : ''}
    ${loanee.idNumber  ? `<div style="font-size:11px;color:#4b5563;margin-top:2px;"><strong>ID / Omang:</strong> ${loanee.idNumber}</div>` : ''}
  </td>
  <td style="padding:20px 28px;text-align:right;vertical-align:top;">
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-bottom:5px;">Account No.</div>
    <div style="font-size:15px;font-weight:700;font-family:monospace;color:#14532d;">${loanee.loaneeId}</div>
    <div style="margin-top:10px;">
      <span style="background:${totalBalance > 0 ? '#fee2e2' : '#dcfce7'};color:${totalBalance > 0 ? '#dc2626' : '#166534'};padding:4px 14px;border-radius:12px;font-size:10px;font-weight:700;">
        ${totalBalance > 0 ? 'OUTSTANDING' : 'SETTLED'}
      </span>
    </div>
  </td>
</tr>
</table>

<!-- ═══ SUMMARY CARDS ═══ -->
<div class="cards-block" style="background:#f9fafb;border-bottom:1px solid #e5e7eb;padding:18px 28px;">
  <table cellpadding="0" cellspacing="0">
  <tr>
    <td style="width:25%;padding-right:8px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:14px 16px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Total Loans</div>
        <div style="font-size:24px;font-weight:900;color:#111827;margin:6px 0;">${loans.length}</div>
        <div style="font-size:9px;color:#9ca3af;">${activeCount} active &nbsp;·&nbsp; ${overdueCount} overdue &nbsp;·&nbsp; ${settledCount} settled</div>
      </td></tr>
      </table>
    </td>
    <td style="width:25%;padding:0 4px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:14px 16px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Total Borrowed</div>
        <div style="font-size:14px;font-weight:700;color:#111827;margin:6px 0;">BWP ${fmtBWP(totalPrincipal)}</div>
        <div style="font-size:9px;color:#92400e;">+ BWP ${fmtBWP(totalInterest)} interest</div>
      </td></tr>
      </table>
    </td>
    <td style="width:25%;padding:0 4px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:14px 16px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Total Repaid</div>
        <div style="font-size:14px;font-weight:700;color:#166534;margin:6px 0;">BWP ${fmtBWP(totalRepaid)}</div>
        <div style="font-size:9px;color:#9ca3af;">${repayPct}% of gross obligation</div>
      </td></tr>
      </table>
    </td>
    <td style="width:25%;padding-left:8px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid ${totalBalance > 0 ? '#fecaca' : '#e5e7eb'};border-radius:6px;">
      <tr><td style="padding:14px 16px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Balance Due</div>
        <div style="font-size:14px;font-weight:700;color:${totalBalance > 0 ? '#dc2626' : '#166534'};margin:6px 0;">BWP ${fmtBWP(totalBalance)}</div>
        <div style="font-size:9px;color:#9ca3af;">Remaining to repay</div>
      </td></tr>
      </table>
    </td>
  </tr>
  </table>
</div>

<!-- ═══ LOAN DETAILS ═══ -->
<div style="padding:24px 28px 20px;">
  <div style="font-size:10px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:12px;padding-bottom:6px;border-bottom:1px solid #e5e7eb;">
    Loan Details
  </div>
  <table cellpadding="0" cellspacing="0">
    <thead>
      <tr style="background:#f3f4f6;">
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;">Loan ID</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;">Issue Date</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;">Due Date</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;">Principal</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;">Interest Accrued</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;">Repaid</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;">Balance</th>
        <th style="padding:9px 10px;text-align:center;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${loanRows || `<tr><td colspan="8" style="padding:20px;text-align:center;color:#9ca3af;font-size:11px;">No loans on record</td></tr>`}
    </tbody>
    <tfoot>
      <tr style="background:#1f2937;color:#fff;font-weight:700;">
        <td style="padding:9px 10px;font-size:10px;border:1px solid #374151;" colspan="3">TOTALS</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #374151;">BWP ${fmtBWP(totalPrincipal)}</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #374151;">BWP ${fmtBWP(totalInterest)}</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #374151;">BWP ${fmtBWP(totalRepaid)}</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #374151;">BWP ${fmtBWP(totalBalance)}</td>
        <td style="border:1px solid #374151;"></td>
      </tr>
    </tfoot>
  </table>
</div>

${repayments.length > 0 ? `
<!-- ═══ REPAYMENT HISTORY ═══ -->
<div style="padding:4px 28px 24px;">
  <div style="font-size:10px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:12px;padding-bottom:6px;border-bottom:1px solid #e5e7eb;">
    Repayment History
  </div>
  <table cellpadding="0" cellspacing="0">
    <thead>
      <tr style="background:#f3f4f6;">
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;width:20%;">Loan ID</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;width:24%;">Payment Date</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;width:24%;">Amount</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;">Notes</th>
      </tr>
    </thead>
    <tbody>${repaymentRows}</tbody>
    <tfoot>
      <tr style="background:#1f2937;color:#fff;font-weight:700;">
        <td style="padding:9px 10px;font-size:10px;border:1px solid #374151;" colspan="2">TOTAL REPAID</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #374151;">BWP ${fmtBWP(totalRepaid)}</td>
        <td style="border:1px solid #374151;"></td>
      </tr>
    </tfoot>
  </table>
</div>` : ''}

<!-- ═══ FOOTER ═══ -->
<table cellpadding="0" cellspacing="0" style="border-top:1px solid #e5e7eb;margin-top:16px;">
<tr>
  <td style="padding:12px 28px;font-size:9px;color:#9ca3af;">
    This statement is computer-generated and requires no signature. All amounts in Botswana Pula (BWP).
  </td>
  <td style="padding:12px 28px;font-size:9px;color:#9ca3af;text-align:right;">
    Generated: ${generatedStr} &nbsp;·&nbsp; Mugariro &nbsp;·&nbsp; Confidential
  </td>
</tr>
</table>

</body>
</html>`
}

module.exports = { buildStatementHtml }
