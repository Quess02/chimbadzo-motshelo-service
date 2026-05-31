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
    if (status === 'Active')  return { bg: '#dcfce7', text: '#166534' }
    if (status === 'Overdue') return { bg: '#fee2e2', text: '#dc2626' }
    return { bg: '#f3f4f6', text: '#6b7280' }
}

/**
 * Build a full investor portfolio statement HTML.
 *
 * @param {object}   investor     - Investor plain object (investorId, fullName, etc.)
 * @param {object[]} loans        - All non-voided loans with investorId === investor.investorId
 * @param {object[]} funds        - All non-reversed IncomingFunds with investorId === investor.investorId
 * @param {object[]} repayments   - All repayments for the above loans (not reversed)
 * @param {string}   [periodLabel] - e.g. "Monthly — May 2026" or "Loan Issued: LN-20260530-001"
 */
function buildInvestorPortfolioHtml(investor, loans, funds, repayments, periodLabel) {
    const generatedStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
    const period       = periodLabel || generatedStr

    // ── Summary figures ───────────────────────────────────────────────────────
    const totalCapitalInjected = funds.reduce((s, f) => s + (f.amount || 0), 0)
    const totalDeployed        = loans.reduce((s, l) => s + (l.principal || 0), 0)
    const totalRepaid          = repayments.reduce((s, r) => s + (r.amount || 0), 0)
    const totalInterestDue     = loans.reduce((s, l) => s + (l.interestAccrued || 0), 0)
    const totalBalanceDue      = loans.reduce((s, l) => s + (l.balanceDue || 0), 0)
    const netReturn            = totalRepaid - totalDeployed           // can be negative while loans outstanding
    const netReturnPositive    = netReturn >= 0

    const activeCount  = loans.filter(l => l.status === 'Active').length
    const overdueCount = loans.filter(l => l.status === 'Overdue').length
    const paidCount    = loans.filter(l => l.status === 'Paid Off').length

    // ── Funds table rows ───────────────────────────────────────────────────────
    const fundRows = funds.length
        ? funds.map((f, i) => `
        <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f9fafb'};page-break-inside:avoid;">
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#6b7280;">${fmtDate(f.date)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#374151;">${f.description || '—'}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;font-family:monospace;color:#374151;">${f.reference || '—'}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;font-weight:700;color:#166534;">BWP ${fmtBWP(f.amount)}</td>
        </tr>`).join('')
        : `<tr><td colspan="4" style="padding:16px;text-align:center;color:#9ca3af;font-size:11px;">No capital injections on record</td></tr>`

    // ── Loans table rows ───────────────────────────────────────────────────────
    const loanRows = loans.length
        ? loans.map((l, i) => {
            const sc = statusColor(l.status)
            return `
        <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f9fafb'};page-break-inside:avoid;">
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;font-family:monospace;color:#374151;">${l.loanId}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#374151;">${l.borrowerName}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#6b7280;">${fmtDate(l.issueDate)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:${l.status === 'Overdue' ? '#dc2626' : '#6b7280'};">${fmtDate(l.dueDate)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;font-weight:600;color:#111827;">BWP ${fmtBWP(l.principal)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;color:#92400e;">BWP ${fmtBWP(l.interestAccrued)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;color:#166534;">BWP ${fmtBWP(l.totalRepaid)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;font-weight:700;color:${l.balanceDue > 0 ? '#dc2626' : '#166534'};">${l.balanceDue > 0 ? 'BWP ' + fmtBWP(l.balanceDue) : '—'}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:center;">
                <span style="background:${sc.bg};color:${sc.text};padding:2px 8px;border-radius:10px;font-size:9px;font-weight:700;">${l.status}</span>
            </td>
        </tr>`
        }).join('')
        : `<tr><td colspan="9" style="padding:16px;text-align:center;color:#9ca3af;font-size:11px;">No loans funded</td></tr>`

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
<div style="background:#1d4ed8;height:5px;"></div>

<table cellpadding="0" cellspacing="0" style="background:#fff;border-bottom:1px solid #e5e7eb;">
<tr>
  <td style="padding:22px 28px 20px;vertical-align:top;">
    <div style="font-size:26px;font-weight:900;letter-spacing:3px;color:#1e3a8a;">MUGARIRO</div>
    <div style="font-size:10px;color:#6b7280;margin-top:5px;">Plot No. 14146 Gaborone West, Botswana</div>
    <div style="font-size:10px;color:#6b7280;margin-top:2px;">Mobile: 77810155 &nbsp;/&nbsp; 72550240</div>
    <div style="font-size:10px;color:#6b7280;margin-top:2px;">quessmusik02@gmail.com</div>
  </td>
  <td style="padding:22px 28px 20px;text-align:right;vertical-align:top;">
    <div style="display:inline-block;background:#1e3a8a;color:#fff;font-size:11px;font-weight:700;letter-spacing:1.5px;padding:6px 18px;border-radius:4px;text-transform:uppercase;">Investor Portfolio Statement</div>
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-top:14px;">Period</div>
    <div style="font-size:11px;font-weight:600;color:#111827;margin-top:3px;">${period}</div>
    <div style="font-size:9px;color:#9ca3af;margin-top:8px;text-transform:uppercase;letter-spacing:1px;">Generated</div>
    <div style="font-size:10px;color:#374151;margin-top:2px;">${generatedStr}</div>
  </td>
</tr>
</table>

<!-- ═══ INVESTOR INFO ═══ -->
<table cellpadding="0" cellspacing="0" style="border-bottom:1px solid #e5e7eb;" class="no-break">
<tr>
  <td style="padding:20px 28px;vertical-align:top;">
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-bottom:5px;">Investor</div>
    <div style="font-size:18px;font-weight:700;color:#111827;">${investor.fullName}</div>
    ${investor.cellNumber ? `<div style="font-size:11px;color:#4b5563;margin-top:4px;"><strong>Cell:</strong> ${investor.cellNumber}</div>` : ''}
    ${investor.email     ? `<div style="font-size:11px;color:#4b5563;margin-top:2px;"><strong>Email:</strong> ${investor.email}</div>` : ''}
    ${investor.idNumber  ? `<div style="font-size:11px;color:#4b5563;margin-top:2px;"><strong>ID / Omang:</strong> ${investor.idNumber}</div>` : ''}
  </td>
  <td style="padding:20px 28px;text-align:right;vertical-align:top;">
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-bottom:5px;">Investor ID</div>
    <div style="font-size:15px;font-weight:700;font-family:monospace;color:#1e3a8a;">${investor.investorId}</div>
    <div style="font-size:10px;color:#6b7280;margin-top:10px;">Date Joined: <strong style="color:#374151;">${fmtDate(investor.dateJoined)}</strong></div>
    <div style="margin-top:8px;">
      <span style="background:${investor.status === 'Active' ? '#dbeafe' : '#f3f4f6'};color:${investor.status === 'Active' ? '#1d4ed8' : '#6b7280'};padding:4px 14px;border-radius:12px;font-size:10px;font-weight:700;">
        ${investor.status}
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
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Capital Injected</div>
        <div style="font-size:13px;font-weight:700;color:#1e3a8a;margin:5px 0;">BWP ${fmtBWP(totalCapitalInjected)}</div>
        <div style="font-size:9px;color:#9ca3af;">${funds.length} injection(s)</div>
      </td></tr>
      </table>
    </td>
    <td style="width:20%;padding:0 3px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Deployed in Loans</div>
        <div style="font-size:13px;font-weight:700;color:#92400e;margin:5px 0;">BWP ${fmtBWP(totalDeployed)}</div>
        <div style="font-size:9px;color:#9ca3af;">${loans.length} loan(s) · ${activeCount} active</div>
      </td></tr>
      </table>
    </td>
    <td style="width:20%;padding:0 3px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Repaid to Date</div>
        <div style="font-size:13px;font-weight:700;color:#166534;margin:5px 0;">BWP ${fmtBWP(totalRepaid)}</div>
        <div style="font-size:9px;color:#9ca3af;">incl. interest</div>
      </td></tr>
      </table>
    </td>
    <td style="width:20%;padding:0 3px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid ${totalBalanceDue > 0 ? '#fecaca' : '#e5e7eb'};border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Outstanding Balance</div>
        <div style="font-size:13px;font-weight:700;color:${totalBalanceDue > 0 ? '#dc2626' : '#166534'};margin:5px 0;">BWP ${fmtBWP(totalBalanceDue)}</div>
        <div style="font-size:9px;color:#9ca3af;">${overdueCount} overdue &nbsp;·&nbsp; ${paidCount} settled</div>
      </td></tr>
      </table>
    </td>
    <td style="width:20%;padding-left:6px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid ${netReturnPositive ? '#bbf7d0' : '#fecaca'};border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Net Return</div>
        <div style="font-size:13px;font-weight:700;color:${netReturnPositive ? '#166534' : '#dc2626'};margin:5px 0;">${netReturnPositive ? '+' : ''}BWP ${fmtBWP(Math.abs(netReturn))}</div>
        <div style="font-size:9px;color:#9ca3af;">Interest pending: BWP ${fmtBWP(totalInterestDue)}</div>
      </td></tr>
      </table>
    </td>
  </tr>
  </table>
</div>

<!-- ═══ CAPITAL INJECTIONS ═══ -->
<div class="section" style="padding:24px 28px 0;">
  <div style="font-size:10px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:12px;padding-bottom:6px;border-bottom:2px solid #1e3a8a;">
    Capital Injections
  </div>
  <table cellpadding="0" cellspacing="0">
    <thead>
      <tr style="background:#eff6ff;">
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;width:18%;">Date</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;">Description</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;width:22%;">Reference</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;width:22%;">Amount</th>
      </tr>
    </thead>
    <tbody>${fundRows}</tbody>
    <tfoot>
      <tr style="background:#1e3a8a;color:#fff;font-weight:700;">
        <td style="padding:9px 10px;font-size:10px;border:1px solid #1e40af;" colspan="3">TOTAL INJECTED</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #1e40af;">BWP ${fmtBWP(totalCapitalInjected)}</td>
      </tr>
    </tfoot>
  </table>
</div>

<!-- ═══ LOAN PORTFOLIO ═══ -->
<div class="section" style="padding:24px 28px 0;">
  <div style="font-size:10px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:12px;padding-bottom:6px;border-bottom:2px solid #1e3a8a;">
    Loan Portfolio
  </div>
  <table cellpadding="0" cellspacing="0">
    <thead>
      <tr style="background:#eff6ff;">
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;">Loan ID</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;">Borrower</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;width:12%;">Issue Date</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;width:12%;">Due Date</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;">Principal</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;">Interest</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;">Repaid</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;">Balance</th>
        <th style="padding:9px 10px;text-align:center;font-size:10px;font-weight:700;color:#1e3a8a;border:1px solid #e5e7eb;">Status</th>
      </tr>
    </thead>
    <tbody>${loanRows}</tbody>
    <tfoot>
      <tr style="background:#1e3a8a;color:#fff;font-weight:700;">
        <td style="padding:9px 10px;font-size:10px;border:1px solid #1e40af;" colspan="4">TOTALS</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #1e40af;">BWP ${fmtBWP(totalDeployed)}</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #1e40af;">BWP ${fmtBWP(totalInterestDue)}</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #1e40af;">BWP ${fmtBWP(totalRepaid)}</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #1e40af;">BWP ${fmtBWP(totalBalanceDue)}</td>
        <td style="border:1px solid #1e40af;"></td>
      </tr>
    </tfoot>
  </table>
</div>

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

module.exports = { buildInvestorPortfolioHtml }
