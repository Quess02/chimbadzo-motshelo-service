'use strict'
require('dotenv').config()
const mongoose = require('mongoose')

// Load models so mongoose registers the collections
require('../model/Investor')
require('../model/LmsLoanee')
require('../model/LmsLoan')
require('../model/LmsRepayment')
require('../model/IncomingFund')

const DB_URL = process.env.DB_URL || 'mongodb://localhost:27017/cash-loan'

const due = (d) => { const x = new Date(d); x.setDate(x.getDate() + 30); return x }

// ── Investor IDs  (INV-YYYYMMDD-DDD based on dateJoined) ────────────────────
const INV_TAWANDA   = 'INV-20260303-001'
const INV_CHRISTINE = 'INV-20260415-001'

// ── Loanee IDs  (LN-YYYYMMDD-DDD; all registered 2026-04-01) ────────────────
const LN = {
    TAWANDA:    'LN-20260401-001',
    MAI:        'LN-20260401-002',
    FORTUNE:    'LN-20260401-003',
    SAMUEL:     'LN-20260401-004',
    CONEY:      'LN-20260401-005',
    TENEI:      'LN-20260401-006',
    CHRISTINE:  'LN-20260401-007',
    MAAGWE:     'LN-20260401-008',
    KESSIE:     'LN-20260401-009',
    SOLO:       'LN-20260401-010',
}

// ── Loan IDs  (L-YYYYMMDD-DDD based on issueDate, counter per day) ──────────
const L = {
    '01': 'L-20260405-001',  // 2026-04-05
    '02': 'L-20260415-001',  // 2026-04-15 #1
    '03': 'L-20260415-002',  // 2026-04-15 #2
    '04': 'L-20260415-003',  // 2026-04-15 #3
    '05': 'L-20260416-001',  // 2026-04-16 #1
    '06': 'L-20260416-002',  // 2026-04-16 #2
    '07': 'L-20260417-001',  // 2026-04-17
    '08': 'L-20260418-001',  // 2026-04-18
    '09': 'L-20260419-001',  // 2026-04-19 #1
    '10': 'L-20260419-002',  // 2026-04-19 #2
    '11': 'L-20260419-003',  // 2026-04-19 #3
    '12': 'L-20260423-001',  // 2026-04-23 #1
    '13': 'L-20260423-002',  // 2026-04-23 #2
    '14': 'L-20260424-001',  // 2026-04-24
    '15': 'L-20260501-001',  // 2026-05-01 #1
    '16': 'L-20260501-002',  // 2026-05-01 #2
    '17': 'L-20260501-003',  // 2026-05-01 #3
    '18': 'L-20260509-001',  // 2026-05-09
    '19': 'L-20260510-001',  // 2026-05-10
    '20': 'L-20260520-001',  // 2026-05-20
    '21': 'L-20260521-001',  // 2026-05-21 #1
    '22': 'L-20260521-002',  // 2026-05-21 #2
    '23': 'L-20260522-001',  // 2026-05-22 #1
    '24': 'L-20260522-002',  // 2026-05-22 #2
}

// ── Fund IDs  (IF-YYYYMMDD-DDD based on fund date) ───────────────────────────
const IF = {
    '01': 'IF-20260303-001',  // 2026-03-03
    '02': 'IF-20260415-001',  // 2026-04-15
    '03': 'IF-20260417-001',  // 2026-04-17
    '04': 'IF-20260424-001',  // 2026-04-24
}

// ── Data ────────────────────────────────────────────────────────────────────

const INVESTORS = [
    { investorId: INV_TAWANDA,   fullName: 'Tawanda Kanda',    idNumber: '734117814', cellNumber: '77810155', email: 'tkanda0211@gmail.com', dateJoined: new Date('2026-03-03'), status: 'Active' },
    { investorId: INV_CHRISTINE, fullName: 'Christine',        dateJoined: new Date('2026-04-15'), status: 'Active' },
]

const LOANEES = [
    { loaneeId: LN.TAWANDA,   fullName: 'Tawanda Kanda',     idNumber: '734117814', cellNumber: '77810155', email: 'tkanda0211@gmail.com', dateOfBirth: new Date('1998-11-02'), status: 'Active' },
    { loaneeId: LN.MAI,       fullName: 'Mai Yeokai',        cellNumber: '71615506', status: 'Active' },
    { loaneeId: LN.FORTUNE,   fullName: 'Fortune',           cellNumber: '72718258', status: 'Active' },
    { loaneeId: LN.SAMUEL,    fullName: 'Samuel Mabetho',    cellNumber: '75750555', status: 'Active' },
    { loaneeId: LN.CONEY,     fullName: 'Coney Maposa',      cellNumber: '71432782', status: 'Active' },
    { loaneeId: LN.TENEI,     fullName: 'Tenei Kanda',       cellNumber: '78410145', status: 'Active' },
    { loaneeId: LN.CHRISTINE, fullName: 'Christine Maphosa', cellNumber: '74650721', status: 'Active' },
    { loaneeId: LN.MAAGWE,    fullName: 'Maagwe Tsotlhe',    cellNumber: '74561297', status: 'Active' },
    { loaneeId: LN.KESSIE,    fullName: 'Kessie',  status: 'Active' },
    { loaneeId: LN.SOLO,      fullName: 'Uncle Solo', status: 'Active' },
]

const FUNDS = [
    { fundId: IF['01'], date: new Date('2026-03-03'), description: 'Opening capital injection', amount: 1238.94, reference: 'Savings',        notes: 'Tawanda initial capital',  investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda' },
    { fundId: IF['02'], date: new Date('2026-04-15'), description: 'Fund injection',            amount: 1000,    reference: 'Owner - Initial', notes: 'Christine initial Capital', investorId: INV_CHRISTINE, investorName: 'Christine'     },
    { fundId: IF['03'], date: new Date('2026-04-17'), description: 'Cash Injection',            amount: 2000,    reference: 'Motshelo-1000',   notes: 'Tawanda capital',          investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda' },
    { fundId: IF['04'], date: new Date('2026-04-24'), description: 'Cash Injection',            amount: 1000,    reference: 'Motshelo-1000',   notes: 'Tawanda capital',          investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda' },
]

const LOANS = [
    { loanId: L['01'], loaneeId: LN.TAWANDA,   borrowerName: 'Tawanda Kanda',     investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-04-05'), dueDate: due('2026-04-05'), principal: 623.7,  interestRate: 0.3, interestAccrued: 280.35, totalRepaid: 500,    balanceDue: 404.05, daysOut: 47, cycles: 2, status: 'Overdue'  },
    { loanId: L['02'], loaneeId: LN.MAI,        borrowerName: 'Mai Yeokai',        investorId: INV_CHRISTINE, investorName: 'Christine',     issueDate: new Date('2026-04-15'), dueDate: due('2026-04-15'), principal: 500,    interestRate: 0.3, interestAccrued: 300,    totalRepaid: 150,    balanceDue: 650,    daysOut: 37, cycles: 2, status: 'Overdue'  },
    { loanId: L['03'], loaneeId: LN.SAMUEL,     borrowerName: 'Samuel Mabetho',    investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-04-15'), dueDate: due('2026-04-15'), principal: 100,    interestRate: 0.3, interestAccrued: 30,     totalRepaid: 130,    balanceDue: 0,      daysOut: 37, cycles: 2, status: 'Paid Off' },
    { loanId: L['04'], loaneeId: LN.CONEY,      borrowerName: 'Coney Maposa',      investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-04-15'), dueDate: due('2026-04-15'), principal: 100,    interestRate: 0.3, interestAccrued: 30,     totalRepaid: 130,    balanceDue: 0,      daysOut: 37, cycles: 2, status: 'Paid Off' },
    { loanId: L['05'], loaneeId: LN.FORTUNE,    borrowerName: 'Fortune',           investorId: INV_CHRISTINE, investorName: 'Christine',     issueDate: new Date('2026-04-16'), dueDate: due('2026-04-16'), principal: 500,    interestRate: 0.3, interestAccrued: 300,    totalRepaid: 150,    balanceDue: 650,    daysOut: 36, cycles: 2, status: 'Overdue'  },
    { loanId: L['06'], loaneeId: LN.TAWANDA,    borrowerName: 'Tawanda Kanda',     investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-04-16'), dueDate: due('2026-04-16'), principal: 415.24, interestRate: 0.3, interestAccrued: 124.57, totalRepaid: 539.81, balanceDue: 0,      daysOut: 36, cycles: 2, status: 'Paid Off' },
    { loanId: L['07'], loaneeId: LN.TENEI,      borrowerName: 'Tenei Kanda',       investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-04-17'), dueDate: due('2026-04-17'), principal: 500,    interestRate: 0.3, interestAccrued: 300,    totalRepaid: 150,    balanceDue: 650,    daysOut: 35, cycles: 2, status: 'Overdue'  },
    { loanId: L['08'], loaneeId: LN.CHRISTINE,  borrowerName: 'Christine Maphosa', investorId: INV_CHRISTINE, investorName: 'Christine',     issueDate: new Date('2026-04-18'), dueDate: due('2026-04-18'), principal: 400,    interestRate: 0.3, interestAccrued: 240,    totalRepaid: 120,    balanceDue: 520,    daysOut: 34, cycles: 2, status: 'Overdue'  },
    { loanId: L['09'], loaneeId: LN.TAWANDA,    borrowerName: 'Tawanda Kanda',     investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-04-19'), dueDate: due('2026-04-19'), principal: 300,    interestRate: 0.3, interestAccrued: 171,    totalRepaid: 120,    balanceDue: 351,    daysOut: 33, cycles: 2, status: 'Overdue'  },
    { loanId: L['10'], loaneeId: LN.MAAGWE,     borrowerName: 'Maagwe Tsotlhe',    investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-04-19'), dueDate: due('2026-04-19'), principal: 200,    interestRate: 0.3, interestAccrued: 60,     totalRepaid: 260,    balanceDue: 0,      daysOut: 33, cycles: 2, status: 'Paid Off' },
    { loanId: L['11'], loaneeId: LN.CONEY,      borrowerName: 'Coney Maposa',      investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-04-19'), dueDate: due('2026-04-19'), principal: 150,    interestRate: 0.3, interestAccrued: 45,     totalRepaid: 195,    balanceDue: 0,      daysOut: 33, cycles: 2, status: 'Paid Off' },
    { loanId: L['12'], loaneeId: LN.TENEI,      borrowerName: 'Tenei Kanda',       investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-04-23'), dueDate: due('2026-04-23'), principal: 150,    interestRate: 0.3, interestAccrued: 45,     totalRepaid: 45,     balanceDue: 150,    daysOut: 29, cycles: 1, status: 'Active'   },
    { loanId: L['13'], loaneeId: LN.SAMUEL,     borrowerName: 'Samuel Mabetho',    investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-04-23'), dueDate: due('2026-04-23'), principal: 50,     interestRate: 0.3, interestAccrued: 115,    totalRepaid: 165,    balanceDue: 0,      daysOut: 29, cycles: 1, status: 'Paid Off' },
    { loanId: L['14'], loaneeId: LN.TAWANDA,    borrowerName: 'Tawanda Kanda',     investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-04-24'), dueDate: due('2026-04-24'), principal: 1000,   interestRate: 0.3, interestAccrued: 300,    totalRepaid: 300,    balanceDue: 1000,   daysOut: 28, cycles: 1, status: 'Active'   },
    { loanId: L['15'], loaneeId: LN.SAMUEL,     borrowerName: 'Samuel Mabetho',    investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-05-01'), dueDate: due('2026-05-01'), principal: 200,    interestRate: 0.3, interestAccrued: 60,     totalRepaid: 0,      balanceDue: 260,    daysOut: 21, cycles: 1, status: 'Active'   },
    { loanId: L['16'], loaneeId: LN.SAMUEL,     borrowerName: 'Samuel Mabetho',    investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-05-01'), dueDate: due('2026-05-01'), principal: 400,    interestRate: 0.3, interestAccrued: 120,    totalRepaid: 0,      balanceDue: 520,    daysOut: 21, cycles: 1, status: 'Active'   },
    { loanId: L['17'], loaneeId: LN.SAMUEL,     borrowerName: 'Samuel Mabetho',    investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-05-01'), dueDate: due('2026-05-01'), principal: 500,    interestRate: 0.3, interestAccrued: 150,    totalRepaid: 0,      balanceDue: 650,    daysOut: 21, cycles: 1, status: 'Active'   },
    { loanId: L['18'], loaneeId: LN.MAAGWE,     borrowerName: 'Maagwe Tsotlhe',    investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-05-09'), dueDate: due('2026-05-09'), principal: 1000,   interestRate: 0.3, interestAccrued: 300,    totalRepaid: 0,      balanceDue: 1300,   daysOut: 13, cycles: 1, status: 'Active'   },
    { loanId: L['19'], loaneeId: LN.CONEY,      borrowerName: 'Coney Maposa',      investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-05-10'), dueDate: due('2026-05-10'), principal: 200,    interestRate: 0.3, interestAccrued: 60,     totalRepaid: 0,      balanceDue: 260,    daysOut: 12, cycles: 1, status: 'Active'   },
    { loanId: L['20'], loaneeId: LN.CONEY,      borrowerName: 'Coney Maposa',      investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-05-20'), dueDate: due('2026-05-20'), principal: 150,    interestRate: 0.3, interestAccrued: 45,     totalRepaid: 0,      balanceDue: 195,    daysOut: 2,  cycles: 1, status: 'Active'   },
    { loanId: L['21'], loaneeId: LN.SAMUEL,     borrowerName: 'Samuel Mabetho',    investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-05-21'), dueDate: due('2026-05-21'), principal: 50,     interestRate: 0.3, interestAccrued: 15,     totalRepaid: 0,      balanceDue: 65,     daysOut: 1,  cycles: 1, status: 'Active'   },
    { loanId: L['22'], loaneeId: LN.KESSIE,     borrowerName: 'Kessie',            investorId: INV_CHRISTINE, investorName: 'Christine',     issueDate: new Date('2026-05-21'), dueDate: due('2026-05-21'), principal: 200,    interestRate: 0.3, interestAccrued: 60,     totalRepaid: 0,      balanceDue: 260,    daysOut: 1,  cycles: 1, status: 'Active'   },
    { loanId: L['23'], loaneeId: LN.SAMUEL,     borrowerName: 'Samuel Mabetho',    investorId: INV_TAWANDA,   investorName: 'Tawanda Kanda', issueDate: new Date('2026-05-22'), dueDate: due('2026-05-22'), principal: 100,    interestRate: 0.3, interestAccrued: 30,     totalRepaid: 0,      balanceDue: 130,    daysOut: 0,  cycles: 1, status: 'Active'   },
    { loanId: L['24'], loaneeId: LN.SOLO,       borrowerName: 'Uncle Solo',        issueDate: new Date('2026-05-22'), dueDate: due('2026-05-22'),                                                             principal: 330,    interestRate: 0.3, interestAccrued: 99,     totalRepaid: 0,      balanceDue: 429,    daysOut: 0,  cycles: 1, status: 'Active'   },
]

const REPAYMENTS = [
    { repaymentId: 'R001', loanId: L['04'], loaneeId: LN.CONEY,     borrowerName: 'Coney Maposa',      paymentDate: new Date('2026-04-28'), amount: 130,    balanceBefore: 130,    balanceAfter: 0      },
    { repaymentId: 'R002', loanId: L['11'], loaneeId: LN.CONEY,     borrowerName: 'Coney Maposa',      paymentDate: new Date('2026-04-28'), amount: 195,    balanceBefore: 195,    balanceAfter: 0      },
    { repaymentId: 'R003', loanId: L['03'], loaneeId: LN.SAMUEL,    borrowerName: 'Samuel Mabetho',    paymentDate: new Date('2026-04-28'), amount: 130,    balanceBefore: 130,    balanceAfter: 0      },
    { repaymentId: 'R004', loanId: L['13'], loaneeId: LN.SAMUEL,    borrowerName: 'Samuel Mabetho',    paymentDate: new Date('2026-04-28'), amount: 165,    balanceBefore: 165,    balanceAfter: 0      },
    { repaymentId: 'R005', loanId: L['01'], loaneeId: LN.TAWANDA,   borrowerName: 'Tawanda Kanda',     paymentDate: new Date('2026-04-29'), amount: 500,    balanceBefore: 904.05, balanceAfter: 404.05 },
    { repaymentId: 'R006', loanId: L['10'], loaneeId: LN.MAAGWE,    borrowerName: 'Maagwe Tsotlhe',    paymentDate: new Date('2026-05-09'), amount: 260,    balanceBefore: 260,    balanceAfter: 0      },
    { repaymentId: 'R007', loanId: L['06'], loaneeId: LN.TAWANDA,   borrowerName: 'Tawanda Kanda',     paymentDate: new Date('2026-05-10'), amount: 539.81, balanceBefore: 539.81, balanceAfter: 0      },
    { repaymentId: 'R008', loanId: L['02'], loaneeId: LN.MAI,       borrowerName: 'Mai Yeokai',        paymentDate: new Date('2026-05-11'), amount: 150,    balanceBefore: 800,    balanceAfter: 650    },
    { repaymentId: 'R009', loanId: L['05'], loaneeId: LN.FORTUNE,   borrowerName: 'Fortune',           paymentDate: new Date('2026-05-12'), amount: 150,    balanceBefore: 800,    balanceAfter: 650    },
    { repaymentId: 'R010', loanId: L['07'], loaneeId: LN.TENEI,     borrowerName: 'Tenei Kanda',       paymentDate: new Date('2026-05-13'), amount: 150,    balanceBefore: 800,    balanceAfter: 650    },
    { repaymentId: 'R011', loanId: L['12'], loaneeId: LN.TENEI,     borrowerName: 'Tenei Kanda',       paymentDate: new Date('2026-05-14'), amount: 45,     balanceBefore: 195,    balanceAfter: 150    },
    { repaymentId: 'R012', loanId: L['08'], loaneeId: LN.CHRISTINE, borrowerName: 'Christine Maphosa', paymentDate: new Date('2026-05-15'), amount: 120,    balanceBefore: 640,    balanceAfter: 520    },
    { repaymentId: 'R013', loanId: L['09'], loaneeId: LN.TAWANDA,   borrowerName: 'Tawanda Kanda',     paymentDate: new Date('2026-05-16'), amount: 120,    balanceBefore: 471,    balanceAfter: 351    },
    { repaymentId: 'R014', loanId: L['14'], loaneeId: LN.TAWANDA,   borrowerName: 'Tawanda Kanda',     paymentDate: new Date('2026-05-17'), amount: 300,    balanceBefore: 1300,   balanceAfter: 1000   },
]

// ── Seed ────────────────────────────────────────────────────────────────────

async function seedLmsData() {
    await mongoose.connect(DB_URL)
    console.log('Connected to MongoDB')

    const db = mongoose.connection.db

    const cols = ['investors', 'lmsloanees', 'lmsloans', 'lmsrepayments', 'incomingfunds', 'lmstransactions']
    await Promise.all(cols.map(c => db.collection(c).deleteMany({})))
    console.log('Collections cleared:', cols.join(', '))

    // insertMany bypasses pre-save hooks — IDs are provided explicitly above
    await db.collection('investors').insertMany(INVESTORS)
    console.log(`Investors:      ${INVESTORS.length}`)

    await db.collection('lmsloanees').insertMany(LOANEES)
    console.log(`Loanees:        ${LOANEES.length}`)

    await db.collection('incomingfunds').insertMany(FUNDS)
    console.log(`Incoming Funds: ${FUNDS.length}`)

    await db.collection('lmsloans').insertMany(LOANS)
    console.log(`Loans:          ${LOANS.length}`)

    await db.collection('lmsrepayments').insertMany(REPAYMENTS)
    console.log(`Repayments:     ${REPAYMENTS.length}`)

    console.log('\nSeed complete.')
    await mongoose.connection.close()
}

module.exports = seedLmsData

if (require.main === module) {
    seedLmsData().catch(err => { console.error(err); process.exit(1) })
}
