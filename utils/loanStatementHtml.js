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

/**
 * Rebuilds the full transaction ledger from first principles,
 * replaying each 30-day cycle exactly as the scheduler does.
 */
function buildLedger(loan, repayments) {
    const issueDate = new Date(loan.issueDate)
    const rate      = loan.interestRate || 0.3
    const cycles    = loan.cycles || 1

    const sorted = [...repayments].sort((a, b) => new Date(a.paymentDate) - new Date(b.paymentDate))

    const rows = []
    let balance = parseFloat(loan.principal.toFixed(2))

    // ── Opening: loan disbursement ─────────────────────────────────────────
    rows.push({
        date:        issueDate,
        description: 'Loan Disbursement',
        debit:       loan.principal,
        credit:      null,
        balance,
        rowType:     'open',
    })

    // ── One row per cycle ──────────────────────────────────────────────────
    for (let c = 1; c <= cycles; c++) {
        if (balance <= 0) break

        const cycleStart = new Date(issueDate)
        cycleStart.setDate(cycleStart.getDate() + (c - 1) * 30)
        const cycleEnd = new Date(issueDate)
        cycleEnd.setDate(cycleEnd.getDate() + c * 30)

        // Interest charge
        const interest = parseFloat((balance * rate).toFixed(2))
        balance        = parseFloat((balance + interest).toFixed(2))
        rows.push({
            date:        cycleStart,
            description: `Interest Applied – Cycle ${c} (${(rate * 100).toFixed(0)}%)`,
            debit:       interest,
            credit:      null,
            balance,
            rowType:     'interest',
        })

        // Repayments in this cycle window
        sorted
            .filter(r => { const pd = new Date(r.paymentDate); return pd >= cycleStart && pd < cycleEnd })
            .forEach(r => {
                balance = parseFloat(Math.max(0, balance - r.amount).toFixed(2))
                rows.push({
                    date:        new Date(r.paymentDate),
                    description: 'Payment Received' + (r.notes ? ` — ${r.notes}` : ''),
                    debit:       null,
                    credit:      r.amount,
                    balance,
                    rowType:     'payment',
                })
            })
    }

    // ── Any repayments recorded after the last cycle window ───────────────
    const lastCycleEnd = new Date(issueDate)
    lastCycleEnd.setDate(lastCycleEnd.getDate() + cycles * 30)
    sorted
        .filter(r => new Date(r.paymentDate) >= lastCycleEnd)
        .forEach(r => {
            balance = parseFloat(Math.max(0, balance - r.amount).toFixed(2))
            rows.push({
                date:        new Date(r.paymentDate),
                description: 'Payment Received' + (r.notes ? ` — ${r.notes}` : ''),
                debit:       null,
                credit:      r.amount,
                balance,
                rowType:     'payment',
            })
        })

    return rows
}

function buildLoanStatementHtml(loan, loanee, repayments) {
    const generatedStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })
    const ledger       = buildLedger(loan, repayments)
    const sc           = statusColor(loan.status)

    const totalDebits  = ledger.filter(r => r.debit  != null).reduce((s, r) => s + r.debit,  0)
    const totalCredits = ledger.filter(r => r.credit != null).reduce((s, r) => s + r.credit, 0)
    const closingBal   = ledger.length ? ledger[ledger.length - 1].balance : loan.balanceDue

    const ledgerRows = ledger.map((r, i) => {
        const isPayment  = r.rowType === 'payment'
        const isInterest = r.rowType === 'interest'
        const isOpen     = r.rowType === 'open'

        const descColor  = isOpen ? '#111827' : isInterest ? '#92400e' : '#166534'
        const descWeight = isOpen ? '700' : '400'

        return `
        <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f9fafb'};page-break-inside:avoid;">
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:#6b7280;white-space:nowrap;">${fmtDate(r.date)}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;color:${descColor};font-weight:${descWeight};">${r.description}</td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;color:${isInterest ? '#92400e' : '#dc2626'};font-weight:600;">
                ${r.debit != null ? 'BWP ' + fmtBWP(r.debit) : '<span style="color:#d1d5db;">—</span>'}
            </td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;color:#166534;font-weight:600;">
                ${r.credit != null ? 'BWP ' + fmtBWP(r.credit) : '<span style="color:#d1d5db;">—</span>'}
            </td>
            <td style="padding:8px 10px;border:1px solid #e5e7eb;font-size:10px;text-align:right;font-weight:700;color:${r.balance > 0 ? '#111827' : '#166534'};">
                BWP ${fmtBWP(r.balance)}
            </td>
        </tr>`
    }).join('')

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
    <div style="display:inline-block;background:#14532d;color:#fff;font-size:11px;font-weight:700;letter-spacing:1.5px;padding:6px 18px;border-radius:4px;text-transform:uppercase;">Loan Statement</div>
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-top:14px;">Generated</div>
    <div style="font-size:11px;font-weight:600;color:#111827;margin-top:3px;">${generatedStr}</div>
  </td>
</tr>
</table>

<!-- ═══ LOAN + BORROWER INFO ═══ -->
<table cellpadding="0" cellspacing="0" style="border-bottom:1px solid #e5e7eb;" class="no-break">
<tr>
  <!-- Borrower -->
  <td style="padding:18px 28px;vertical-align:top;width:50%;">
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">Borrower</div>
    <div style="font-size:17px;font-weight:700;color:#111827;">${loan.borrowerName}</div>
    ${loanee && loanee.cellNumber ? `<div style="font-size:11px;color:#4b5563;margin-top:3px;"><strong>Cell:</strong> ${loanee.cellNumber}</div>` : ''}
    ${loanee && loanee.idNumber   ? `<div style="font-size:11px;color:#4b5563;margin-top:2px;"><strong>ID / Omang:</strong> ${loanee.idNumber}</div>` : ''}
  </td>
  <!-- Loan details -->
  <td style="padding:18px 28px;vertical-align:top;text-align:right;">
    <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">Loan Reference</div>
    <div style="font-size:15px;font-weight:700;font-family:monospace;color:#14532d;">${loan.loanId}</div>
    <div style="margin-top:10px;margin-bottom:6px;">
      <span style="background:${sc.bg};color:${sc.text};padding:4px 14px;border-radius:12px;font-size:10px;font-weight:700;">${loan.status}</span>
    </div>
    <div style="font-size:10px;color:#6b7280;margin-top:8px;">
      Issue: <strong style="color:#111827;">${fmtDate(loan.issueDate)}</strong>
      &nbsp;&nbsp;Due: <strong style="color:${loan.status === 'Overdue' ? '#dc2626' : '#111827'};">${fmtDate(loan.dueDate)}</strong>
    </div>
    <div style="font-size:10px;color:#6b7280;margin-top:4px;">
      Rate: <strong style="color:#92400e;">${((loan.interestRate || 0.3) * 100).toFixed(0)}% per 30-day cycle</strong>
      &nbsp;&nbsp;Cycles: <strong style="color:#111827;">${loan.cycles}</strong>
    </div>
  </td>
</tr>
</table>

<!-- ═══ SUMMARY CARDS ═══ -->
<div class="no-break" style="background:#f9fafb;border-bottom:1px solid #e5e7eb;padding:16px 28px;">
  <table cellpadding="0" cellspacing="0">
  <tr>
    <td style="width:25%;padding-right:8px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Principal</div>
        <div style="font-size:14px;font-weight:700;color:#111827;margin:5px 0;">BWP ${fmtBWP(loan.principal)}</div>
        <div style="font-size:9px;color:#9ca3af;">Loan amount</div>
      </td></tr>
      </table>
    </td>
    <td style="width:25%;padding:0 4px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Interest Accrued</div>
        <div style="font-size:14px;font-weight:700;color:#92400e;margin:5px 0;">BWP ${fmtBWP(loan.interestAccrued)}</div>
        <div style="font-size:9px;color:#9ca3af;">${loan.cycles} cycle(s) at ${((loan.interestRate || 0.3) * 100).toFixed(0)}%</div>
      </td></tr>
      </table>
    </td>
    <td style="width:25%;padding:0 4px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e5e7eb;border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Total Repaid</div>
        <div style="font-size:14px;font-weight:700;color:#166534;margin:5px 0;">BWP ${fmtBWP(loan.totalRepaid)}</div>
        <div style="font-size:9px;color:#9ca3af;">${repayments.length} payment(s)</div>
      </td></tr>
      </table>
    </td>
    <td style="width:25%;padding-left:8px;">
      <table cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid ${loan.balanceDue > 0 ? '#fecaca' : '#e5e7eb'};border-radius:6px;">
      <tr><td style="padding:12px 14px;text-align:center;">
        <div style="font-size:9px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Balance Due</div>
        <div style="font-size:14px;font-weight:700;color:${loan.balanceDue > 0 ? '#dc2626' : '#166534'};margin:5px 0;">BWP ${fmtBWP(loan.balanceDue)}</div>
        <div style="font-size:9px;color:#9ca3af;">${loan.balanceDue > 0 ? 'Outstanding' : 'Fully settled'}</div>
      </td></tr>
      </table>
    </td>
  </tr>
  </table>
</div>

<!-- ═══ TRANSACTION LEDGER ═══ -->
<div style="padding:24px 28px 20px;">
  <div style="font-size:10px;font-weight:700;color:#374151;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:12px;padding-bottom:6px;border-bottom:1px solid #e5e7eb;">
    Transaction Ledger
  </div>
  <table cellpadding="0" cellspacing="0">
    <thead>
      <tr style="background:#f3f4f6;">
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;width:14%;">Date</th>
        <th style="padding:9px 10px;text-align:left;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;">Description</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;width:18%;">Debit (BWP)</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;width:18%;">Credit (BWP)</th>
        <th style="padding:9px 10px;text-align:right;font-size:10px;font-weight:700;color:#374151;border:1px solid #e5e7eb;width:18%;">Balance (BWP)</th>
      </tr>
    </thead>
    <tbody>
      ${ledgerRows || `<tr><td colspan="5" style="padding:20px;text-align:center;color:#9ca3af;font-size:11px;">No transactions</td></tr>`}
    </tbody>
    <tfoot>
      <tr style="background:#1f2937;color:#fff;font-weight:700;">
        <td style="padding:9px 10px;font-size:10px;border:1px solid #374151;" colspan="2">CLOSING BALANCE</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #374151;">BWP ${fmtBWP(totalDebits)}</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #374151;">BWP ${fmtBWP(totalCredits)}</td>
        <td style="padding:9px 10px;font-size:10px;text-align:right;border:1px solid #374151;">BWP ${fmtBWP(closingBal)}</td>
      </tr>
    </tfoot>
  </table>
</div>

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

module.exports = { buildLoanStatementHtml }
