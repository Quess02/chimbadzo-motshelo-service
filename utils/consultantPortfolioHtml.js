'use strict'

function fmtBWP(n) {
    return Number(n || 0).toLocaleString('en-BW', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function fmtDate(d) {
    if (!d) return '—'
    try { return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) }
    catch { return String(d).split('T')[0] }
}

function loanStatusColor(status) {
    if (status === 'Active')  return { bg: '#dcfce7', text: '#166534' }
    if (status === 'Overdue') return { bg: '#fee2e2', text: '#dc2626' }
    return { bg: '#f3f4f6', text: '#6b7280' }
}

function commissionStatusColor(status) {
    if (status === 'paid')      return { bg: '#dcfce7', text: '#166534' }
    if (status === 'partial')   return { bg: '#fef9c3', text: '#854d0e' }
    if (status === 'pending')   return { bg: '#dbeafe', text: '#1d4ed8' }
    if (status === 'forfeited') return { bg: '#fee2e2', text: '#dc2626' }
    return { bg: '#f3f4f6', text: '#6b7280' }
}

/**
 * Build a full consultant portfolio statement HTML.
 *
 * @param {object}   consultant   - Consultant plain object
 * @param {object[]} loans        - All loans where consultantId === consultant.consultantId (not voided)
 * @param {object[]} commissions  - All Commission docs for this consultant
 * @param {string}   [periodLabel]
 */
function buildConsultantPortfolioHtml(consultant, loans, commissions, periodLabel) {
    const generatedStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
    const period       = periodLabel || generatedStr

    // ── Commission summary ─────────────────────────────────────────────────────
    const totalCommission = commissions.reduce((s, c) => s + (c.totalCommission || 0), 0)
    const totalPaid       = commissions.reduce((s, c) => s + (c.paidAmount || 0), 0)
    const totalPending    = commissions.filter(c => ['pending', 'partial'].includes(c.status))
                                       .reduce((s, c) => s + (c.totalCommission - c.paidAmount), 0)
    const totalForfeited  = commissions.filter(c => c.status === 'forfeited')
                                       .reduce((s, c) => s + (c.totalCommission || 0), 0)

    const loansReferred   = loans.length
    const activeCount     = loans.filter(l => l.status === 'Active').length
    const overdueCount    = loans.filter(l => l.status === 'Overdue').length
    const paidCount       = loans.filter(l => l.status === 'Paid Off').length
    const totalPrincipal  = loans.reduce((s, l) => s + (l.principal || 0), 0)

    // Build a fast lookup map: loanId → commission
    const commByLoan = {}
    commissions.forEach(c => { commByLoan[c.loanId] = c })

    // ── Loan + commission rows ─────────────────────────────────────────────────
    const loanRows = loans.length
        ? loans.map((l, i) => {
            const lsc = loanStatusColor(l.status)
            const c   = commByLoan[l.loanId]
            const csc = c ? commissionStatusColor(c.status) : { bg: '#f3f4f6', text: '#6b7280' }
            const commTotal   = c ? c.totalCommission : 0
            const commPaid    = c ? c.paidAmount      : 0
            const commPending = c ? Math.max(0, commTotal - commPaid) : 0
            return `
        <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f9fafb'};page-break-inside:avoid;">
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;font-family:monospace;color:#374151;">${l.loanId}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#374151;">${l.borrowerName}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#6b7280;">${fmtDate(l.issueDate)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;font-weight:600;color:#111827;">BWP ${fmtBWP(l.principal)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:center;">
                <span style="background:${lsc.bg};color:${lsc.text};padding:2px 8px;border-radius:10px;font-size:9px;font-weight:700;">${l.status}</span>
            </td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;color:#7c3aed;">
                ${c ? 'BWP ' + fmtBWP(commTotal) : '—'}
            </td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;color:#166534;">
                ${c ? 'BWP ' + fmtBWP(commPaid) : '—'}
            </td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;color:#1d4ed8;">
                ${c && commPending > 0 ? 'BWP ' + fmtBWP(commPending) : '—'}
            </td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:center;">
                ${c ? `<span style="background:${csc.bg};color:${csc.text};padding:2px 8px;border-radius:10px;font-size:9px;font-weight:700;">${c.status.charAt(0).toUpperCase() + c.status.slice(1)}</span>` : '—'}
            </td>
        </tr>`
        }).join('')
        : `<tr><td colspan="9" style="padding:16px;text-align:center;color:#9ca3af;font-size:11px;">No loans referred</td></tr>`

    // ── Commission payout history (recent 30 payouts) ──────────────────────────
    const allPayouts = []
    commissions.forEach(c => {
        (c.payouts || []).forEach(p => {
            allPayouts.push({ ...p, loanId: c.loanId, borrowerName: c.borrowerName })
        })
    })
    allPayouts.sort((a, b) => new Date(b.date) - new Date(a.date))
    const recentPayouts = allPayouts.slice(0, 30)

    const payoutRows = recentPayouts.length
        ? recentPayouts.map((p, i) => `
        <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f9fafb'};page-break-inside:avoid;">
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#6b7280;">${fmtDate(p.date)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;font-family:monospace;color:#374151;">${p.loanId || '—'}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#374151;">${p.borrowerName || '—'}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#6b7280;text-transform:capitalize;">${(p.trigger || '').replace(/_/g, ' ')}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;font-weight:700;color:#166534;">BWP ${fmtBWP(p.amount)}</td>
        </tr>`).join('')
        : `<tr><td colspan="5" style="padding:16px;text-align:center;color:#9ca3af;font-size:11px;">No payouts on record</td></tr>`

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:Arial,sans-serif; color:#111827; background:#fff; font-size:12px; }
  table { border-collapse:collapse; width:100%; }
  @page { margin: 14mm 14mm 16mm 14mm; }
  thead { display:table-header-group; }
  tfoot { display:table-footer-group; }
  tr    { page-break-inside:avoid; }
  .no-break { page-break-inside:avoid; }
  .section  { margin-bottom:24px; }
</style>
</head>
<body>

<!-- ═══ HEADER ═══ -->
<div style="background:#7c3aed;height:5px;"></div>

<table cellpadding="0" cellspacing="0" style="background:#fff;border-bottom:1px solid #e5e7eb;">
<tr>
  <td style="padding:22px 28px 20px;vertical-align:top;">
    <div style="font-size:26px;font-weight:900;letter-spacing:3px;color:#4c1d95;">MUGARIRO</div>
    <div style="font-size:10px;color:#6b7280;margin-top:5px;">Plot No. 14146 Gaborone West, Botswana</div>
    <div style="font-size:10px;color:#6b7280;margin-top:2px;">Mobile: 77810155 &nbsp;/&nbsp; 72550240</div>
    <div style="font-size:10px;color:#6b7280;margin-top:2px;">quessmusik02@gmail.com</div>
  </td>
  <td style="padding:22px 28px 20px;text-align:right;vertical-align:top;">
    <div style="display:inline-block;background:#4c1d95;color:#fff;font-size:11px;font-weight:700;letter-spacing:1.5px;padding:6px 18px;border-radius:4px;text-transform:uppercase;">Consultant Portfolio Statement</div>
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-top:14px;">Period</div>
    <div style="font-size:11px;font-weight:600;color:#111827;margin-top:3px;">${period}</div>
    <div style="font-size:9px;color:#9ca3af;margin-top:8px;text-transform:uppercase;letter-spacing:1px;">Generated</div>
    <div style="font-size:10px;color:#374151;margin-top:2px;">${generatedStr}</div>
  </td>
</tr>
</table>

<!-- ═══ CONSULTANT INFO ═══ -->
<table cellpadding="0" cellspacing="0" style="border-bottom:1px solid #e5e7eb;" class="no-break">
<tr>
  <td style="padding:20px 28px;vertical-align:top;">
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-bottom:5px;">Consultant</div>
    <div style="font-size:18px;font-weight:700;color:#111827;">${consultant.fullName}</div>
    ${consultant.cellNumber ? `<div style="font-size:11px;color:#4b5563;margin-top:4px;"><strong>Cell:</strong> ${consultant.cellNumber}</div>` : ''}
    ${consultant.email      ? `<div style="font-size:11px;color:#4b5563;margin-top:2px;"><strong>Email:</strong> ${consultant.email}</div>` : ''}
    ${consultant.idNumber   ? `<div style="font-size:11px;color:#4b5563;margin-top:2px;"><strong>ID / Omang:</strong> ${consultant.idNumber}</div>` : ''}
  </td>
  <td style="padding:20px 28px;text-align:right;vertical-align:top;">
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-bottom:5px;">Consultant ID</div>
    <div style="font-size:15px;font-weight:700;font-family:monospace;color:#4c1d95;">${consultant.consultantId}</div>
    <div style="font-size:10px;color:#6b7280;margin-top:10px;">Date Joined: <strong style="color:#374151;">${fmtDate(consultant.dateJoined)}</strong></div>
    <div style="font-size:10px;color:#6b7280;margin-top:4px;">Default Commission Model: <strong style="color:#374151;text-transform:capitalize;">${(consultant.defaultCommissionModel || '').replace(/_/g, ' ')}</strong></div>
    <div style="margin-top:8px;">
      <span style="background:${consultant.status === 'Active' ? '#ede9fe' : '#f3f4f6'};color:${consultant.status === 'Active' ? '#7c3aed' : '#6b7280'};padding:4px 14px;border-radius:12px;font-size:10px;font-weight:700;">
        ${consultant.status}
      </span>
    </div>
  </td>
</tr>
</table>

<!-- ═══ SUMMARY CARDS ═══ -->
<div class="no-break" style="background:#f9fafb;border-bottom:1px solid #e5e7eb;padding:18px 28px;">
  <table cellpadding="0" cellspacing="0">
  <tr>
    <td style="width:20%;padding-right:6px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Loans Referred</div>
        <div style="font-size:24px;font-weight:900;color:#111827;margin:4px 0;">${loansReferred}</div>
        <div style="font-size:9px;color:#9ca3af;">${activeCount} active &nbsp;·&nbsp; ${overdueCount} overdue &nbsp;·&nbsp; ${paidCount} settled</div>
      </td></tr>
      </table>
    </td>
    <td style="width:20%;padding:0 3px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Total Principal</div>
        <div style="font-size:13px;font-weight:700;color:#92400e;margin:5px 0;">BWP ${fmtBWP(totalPrincipal)}</div>
        <div style="font-size:9px;color:#9ca3af;">across all loans</div>
      </td></tr>
      </table>
    </td>
    <td style="width:20%;padding:0 3px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Total Commission</div>
        <div style="font-size:13px;font-weight:700;color:#7c3aed;margin:5px 0;">BWP ${fmtBWP(totalCommission)}</div>
        <div style="font-size:9px;color:#9ca3af;">${commissions.length} commission(s)</div>
      </td></tr>
      </table>
    </td>
    <td style="width:20%;padding:0 3px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #bbf7d0;border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Paid Out</div>
        <div style="font-size:13px;font-weight:700;color:#166534;margin:5px 0;">BWP ${fmtBWP(totalPaid)}</div>
        <div style="font-size:9px;color:#9ca3af;">received to date</div>
      </td></tr>
      </table>
    </td>
    <td style="width:20%;padding-left:6px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid ${totalPending > 0 ? '#bfdbfe' : '#e5e7eb'};border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Pending</div>
        <div style="font-size:13px;font-weight:700;color:${totalPending > 0 ? '#1d4ed8' : '#6b7280'};margin:5px 0;">BWP ${fmtBWP(totalPending)}</div>
        <div style="font-size:9px;color:#dc2626;">Forfeited: BWP ${fmtBWP(totalForfeited)}</div>
      </td></tr>
      </table>
    </td>
  </tr>
  </table>
</div>

<!-- ═══ LOAN + COMMISSION DETAIL ═══ -->
<div class="section" style="padding:24px 28px 0;">
  <div style="font-size:10px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:12px;padding-bottom:6px;border-bottom:2px solid #4c1d95;">
    Loan Portfolio &amp; Commission Detail
  </div>
  <table cellpadding="0" cellspacing="0">
    <thead>
      <tr style="background:#f5f3ff;">
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Loan ID</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Borrower</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;width:12%;">Issue Date</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Principal</th>
        <th style="padding:9px 10px;text-align:center;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Loan Status</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Commission</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Paid</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Pending</th>
        <th style="padding:9px 10px;text-align:center;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Comm. Status</th>
      </tr>
    </thead>
    <tbody>${loanRows}</tbody>
    <tfoot>
      <tr style="background:#4c1d95;color:#fff;font-weight:700;">
        <td style="padding:9px 10px;font-size:10px;border:1px solid #5b21b6;" colspan="3">TOTALS</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #5b21b6;">BWP ${fmtBWP(totalPrincipal)}</td>
        <td style="border:1px solid #5b21b6;"></td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #5b21b6;">BWP ${fmtBWP(totalCommission)}</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #5b21b6;">BWP ${fmtBWP(totalPaid)}</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #5b21b6;">BWP ${fmtBWP(totalPending)}</td>
        <td style="border:1px solid #5b21b6;"></td>
      </tr>
    </tfoot>
  </table>
</div>

${recentPayouts.length > 0 ? `
<!-- ═══ COMMISSION PAYOUT HISTORY ═══ -->
<div class="section" style="padding:24px 28px 0;">
  <div style="font-size:10px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:12px;padding-bottom:6px;border-bottom:2px solid #4c1d95;">
    Commission Payout History ${allPayouts.length > 30 ? '(most recent 30)' : ''}
  </div>
  <table cellpadding="0" cellspacing="0">
    <thead>
      <tr style="background:#f5f3ff;">
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;width:18%;">Date</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Loan ID</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Borrower</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Trigger</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#4c1d95;border:1px solid #e5e7eb;">Amount</th>
      </tr>
    </thead>
    <tbody>${payoutRows}</tbody>
    <tfoot>
      <tr style="background:#4c1d95;color:#fff;font-weight:700;">
        <td style="padding:9px 10px;font-size:10px;border:1px solid #5b21b6;" colspan="4">TOTAL PAID OUT</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #5b21b6;">BWP ${fmtBWP(totalPaid)}</td>
      </tr>
    </tfoot>
  </table>
</div>` : ''}

<!-- ═══ FOOTER ═══ -->
<table cellpadding="0" cellspacing="0" style="border-top:1px solid #e5e7eb;margin-top:28px;">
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

module.exports = { buildConsultantPortfolioHtml }
