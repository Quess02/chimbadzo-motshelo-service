'use strict';
/**
 * Seed script — Motshelo 2026 (Jan–May, all closed)
 *
 * The seed only supplies the INPUTS for each account per cycle:
 *   [ monthlyPremPaid, loanThisCycle, repaymentPaid ]
 *
 * Everything else is computed by the system, exactly like real usage:
 *   • missedPrem / latePenaltyInt — derived from the premium paid (penaltyRate% of the shortfall)
 *   • takeover                    — chained from the previous cycle's net balance (total − repayment)
 *   • interest / carriedInterest / total — derived by the CycleEntry pre-save hook (recomputeTotals)
 *
 * Run from the Motshelo Service root:
 *   node seeds/seed2026.js          (idempotent — skips existing entries)
 *   node seeds/seed2026.js --wipe   (drop existing data first)
 */
require('dotenv').config();
const mongoose = require('mongoose');

const Group       = require('../model/Group');
const Contributor = require('../model/Contributor');
const Account     = require('../model/Account');
const Cycle       = require('../model/Cycle');
const CycleEntry  = require('../model/CycleEntry');

const WIPE = process.argv.includes('--wipe');

// ─────────────────────────────────────────────────────────────────────────────
// STATIC DATA
// ─────────────────────────────────────────────────────────────────────────────

const GROUP_CONFIG = {
    name:                'Chimbadzo Motshelo',
    monthlyContribution: 300,
    contributorLoanRate: 10,
    penaltyRate:         30,
    currency:            'BWP',
    isActive:            true,
};

// Members — index order is used throughout (must stay in sync with cycle data).
// Two rows sharing a cellNumber map to the same contributor (different accounts).
const MEMBERS = [
    { fullName: 'Tete',      cellNumber: '+26771000001', accountAlias: 'Tete'       },
    { fullName: 'Mai Sam',   cellNumber: '+26771000002', accountAlias: 'Mai Sam'    },
    { fullName: 'Mai Joe',   cellNumber: '+26771000003', accountAlias: 'Mai Joe'    },  // 1st account
    { fullName: 'Mai Joe',   cellNumber: '+26771000003', accountAlias: 'Mai Joe 2'  },  // 2nd account (same contributor)
    { fullName: 'Mai Chri',  cellNumber: '+26771000005', accountAlias: 'Mai Chri'   },
    { fullName: 'Mai Ethan', cellNumber: '+26771000006', accountAlias: 'Mai Ethan'  },
    { fullName: 'Ba Leo',    cellNumber: '+26771000007', accountAlias: 'Ba Leo'     },
    { fullName: 'Mai T',     cellNumber: '+26771000008', accountAlias: 'Mai T'      },
    { fullName: 'Sammy',     cellNumber: '+26771000009', accountAlias: 'Sammy'      },
    { fullName: 'Mai Hailey',cellNumber: '+26771000010', accountAlias: 'Mai Hailey' },
    { fullName: 'Ba Hailey', cellNumber: '+26771000011', accountAlias: 'Ba Hailey'  },
    { fullName: 'Ba James',  cellNumber: '+26771000012', accountAlias: 'Ba James'   },
    { fullName: 'Tinei',     cellNumber: '+26771000013', accountAlias: 'Tinei'      },
    { fullName: 'Mbuya',     cellNumber: '+26771000014', accountAlias: 'Mbuya'      },
    { fullName: 'Mai Yeo',   cellNumber: '+26771000015', accountAlias: 'Mai Yeo'    },
];

// CYCLES — Jan–May 2026, all closed. (No June: open the next cycle from the app.)
const CYCLES_META = [
    { month: 1, status: 'closed', openedAt: new Date('2026-01-01'), closedAt: new Date('2026-01-31') },
    { month: 2, status: 'closed', openedAt: new Date('2026-02-01'), closedAt: new Date('2026-02-28') },
    { month: 3, status: 'closed', openedAt: new Date('2026-03-01'), closedAt: new Date('2026-03-31') },
    { month: 4, status: 'closed', openedAt: new Date('2026-04-01'), closedAt: new Date('2026-04-30') },
    { month: 5, status: 'closed', openedAt: new Date('2026-05-01'), closedAt: new Date('2026-05-31') },
];

// ─────────────────────────────────────────────────────────────────────────────
// CYCLE INPUTS (per member, per cycle)
//   Each row = [ premiumPaid, loanThisCycle, repaymentPaid ]
//   premiumPaid 0 → missed premium (system adds 30% penalty); 300 → paid in full.
//   Member order must match the MEMBERS array above.
// ─────────────────────────────────────────────────────────────────────────────

//                 prem  loan  repaid
const JAN = [
    [300,    0,   0],  // Tete
    [  0,    0,   0],  // Mai Sam     (missed)
    [300,    0,   0],  // Mai Joe
    [  0,    0,   0],  // Mai Joe 2   (missed)
    [300,    0,   0],  // Mai Chri
    [  0,    0,   0],  // Mai Ethan   (missed)
    [300,  500,   0],  // Ba Leo
    [300, 1000,   0],  // Mai T
    [  0,    0,   0],  // Sammy       (missed)
    [300,    0,   0],  // Mai Hailey
    [300,    0,   0],  // Ba Hailey
    [300, 1000,   0],  // Ba James
    [  0,    0,   0],  // Tinei       (missed)
    [300,    0,   0],  // Mbuya
    [300,  500,   0],  // Mai Yeo
];

const FEB = [
    [300,    0,    0],  // Tete
    [300, 1000,  390],  // Mai Sam
    [300, 1000,    0],  // Mai Joe
    [300,    0,  390],  // Mai Joe 2
    [300,    0,    0],  // Mai Chri
    [300,  360,  100],  // Mai Ethan
    [300, 1000,   50],  // Ba Leo
    [300,    0,  100],  // Mai T
    [300,    0,  390],  // Sammy
    [300,    0,    0],  // Mai Hailey
    [300, 1000,    0],  // Ba Hailey
    [300, 1500,    0],  // Ba James
    [300,    0,  390],  // Tinei
    [300,    0,    0],  // Mbuya
    [300,  500,   50],  // Mai Yeo
];

const MAR = [
    [300,    0,    0],  // Tete
    [300, 1000,  100],  // Mai Sam
    [300,    0,  100],  // Mai Joe
    [300,    0,    0],  // Mai Joe 2
    [300, 2000,    0],  // Mai Chri
    [300,    0,  200],  // Mai Ethan
    [300,  320,  160],  // Ba Leo
    [300,    0,  100],  // Mai T
    [300, 1300,    0],  // Sammy
    [300,    0,    0],  // Mai Hailey
    [300,    0,  100],  // Ba Hailey
    [300,    0,  260],  // Ba James
    [300, 1000,    0],  // Tinei
    [300,    0,    0],  // Mbuya
    [300,    0,  100],  // Mai Yeo
];

const APR = [
    [300,    0,    0],  // Tete
    [300,    0,  100],  // Mai Sam
    [300,    0,  100],  // Mai Joe
    [300,    0,    0],  // Mai Joe 2
    [300,    0,  200],  // Mai Chri
    [300,    0,  200],  // Mai Ethan
    [300, 1930,  200],  // Ba Leo
    [300, 1000,  100],  // Mai T
    [300,    0,  130],  // Sammy
    [300, 2000,    0],  // Mai Hailey
    [300,    0,  100],  // Ba Hailey
    [  0,    0,    0],  // Ba James    (missed)
    [300,    0,  100],  // Tinei
    [300,    0,    0],  // Mbuya
    [300,  600,  100],  // Mai Yeo
];

const MAY = [
    [300, 1000,    0],  // Tete
    [300,    0,  210],  // Mai Sam
    [300,    0,  100],  // Mai Joe
    [300, 1000,    0],  // Mai Joe 2
    [300,    0,  200],  // Mai Chri
    [300,  500,  200],  // Mai Ethan
    [300,  500,  290],  // Ba Leo
    [300,  500,  200],  // Mai T
    [300,    0,  130],  // Sammy
    [300,    0,  200],  // Mai Hailey
    [300,    0,  100],  // Ba Hailey
    [300,    0,  400],  // Ba James
    [300,    0,  100],  // Tinei
    [300, 1000,    0],  // Mbuya
    [  0,  400,    0],  // Mai Yeo     (missed)
];

const ALL_CYCLES_DATA = [JAN, FEB, MAR, APR, MAY];

const r2 = v => Math.round(v * 100) / 100;

// ─────────────────────────────────────────────────────────────────────────────
// SEED
// ─────────────────────────────────────────────────────────────────────────────

async function seed() {
    const uri = process.env.MONGO_URI || process.env.DB_URL;
    if (!uri) throw new Error('MONGO_URI not set in .env');

    console.log('Connecting to MongoDB…');
    await mongoose.connect(uri, { dbName: process.env.MONGO_DB || 'chimbadzo' });
    console.log('Connected.');

    if (WIPE) {
        console.log('--wipe: dropping existing data…');
        await Promise.all([
            Group.deleteMany({}),
            Contributor.deleteMany({}),
            Account.deleteMany({}),
            Cycle.deleteMany({}),
            CycleEntry.deleteMany({}),
        ]);
        console.log('Wiped.');
    }

    // ── Group ────────────────────────────────────────────────────────────────
    let group = await Group.findOne({ name: GROUP_CONFIG.name });
    if (!group) {
        group = await Group.create(GROUP_CONFIG);
        console.log(`Created group: ${group.name}  (${group._id})`);
    } else {
        console.log(`Group already exists: ${group.name}  (${group._id})`);
    }

    const due         = group.monthlyContribution ?? 300;
    const loanRate    = group.contributorLoanRate ?? 10;
    const penaltyRate = group.penaltyRate ?? 30;

    // ── Contributors + Accounts ───────────────────────────────────────────────
    const accountIds = [];
    for (const m of MEMBERS) {
        let contributor = await Contributor.findOne({ cellNumber: m.cellNumber });
        if (!contributor) {
            contributor = await Contributor.create({ fullName: m.fullName, cellNumber: m.cellNumber });
            console.log(`  Created contributor: ${contributor.fullName}  (${contributor._id})`);
        } else {
            console.log(`  Contributor exists: ${contributor.fullName}  (${contributor._id})`);
        }

        const aliasFilter = m.accountAlias
            ? { contributor: contributor._id, alias: m.accountAlias }
            : { contributor: contributor._id, alias: { $in: [null, undefined, ''] } };
        let account = await Account.findOne(aliasFilter);
        if (!account) {
            account = await Account.create({
                contributor: contributor._id,
                alias:       m.accountAlias || undefined,
                joinDate:    new Date('2026-01-01'),
            });
            const label = m.accountAlias ? `${account.accountNumber} [${m.accountAlias}]` : account.accountNumber;
            console.log(`    Created account: ${label}  (${account._id})`);
        } else {
            console.log(`    Account exists: ${account.accountNumber}  (${account._id})`);
        }
        accountIds.push(account._id);
    }

    // ── Cycles + Entries ──────────────────────────────────────────────────────
    // Track each account's carried balance (net = total − repayment) so the seed
    // chains the takeover exactly like getTakeover does in real usage.
    const carried = MEMBERS.map(() => 0);

    for (let ci = 0; ci < CYCLES_META.length; ci++) {
        const meta       = CYCLES_META[ci];
        const cycleData  = ALL_CYCLES_DATA[ci];
        const cycleLabel = `${meta.month.toString().padStart(2, '0')}/2026`;

        let cycle = await Cycle.findOne({ year: 2026, month: meta.month });
        if (!cycle) {
            cycle = await Cycle.create({
                year:     2026,
                month:    meta.month,
                status:   meta.status,
                openedAt: meta.openedAt,
                ...(meta.closedAt ? { closedAt: meta.closedAt } : {}),
            });
            console.log(`\nCreated cycle ${cycleLabel}  status=${meta.status}  (${cycle._id})`);
        } else {
            console.log(`\nCycle ${cycleLabel} exists  status=${cycle.status}  (${cycle._id})`);
        }

        for (let mi = 0; mi < MEMBERS.length; mi++) {
            const [premPaid, loan, repaidRaw] = cycleData[mi];
            const accountId = accountIds[mi];
            const isClosed  = meta.status === 'closed';

            // Derive missed premium + penalty from the premium paid.
            const missedPrem = premPaid >= due ? 0 : r2(due - premPaid);
            const penalty    = missedPrem > 0 ? r2(missedPrem * (penaltyRate / 100)) : 0;
            const contribStatus = premPaid >= due ? 'paid' : (premPaid > 0 ? 'partial' : 'missed');

            // Takeover = previous cycle's net balance (chained, flat). Repayment can't
            // exceed the carried balance.
            const takeover = r2(carried[mi]);
            const repaid   = Math.min(r2(repaidRaw), takeover);

            let entry = await CycleEntry.findOne({ cycle: cycle._id, account: accountId });
            if (entry) {
                console.log(`  Entry exists for ${MEMBERS[mi].fullName} in ${cycleLabel}`);
            } else {
                // interest, carriedInterest and total are filled in by the pre-save hook.
                entry = await CycleEntry.create({
                    cycle:           cycle._id,
                    account:         accountId,
                    monthlyPremDue:  due,
                    monthlyPremPaid: r2(premPaid),
                    contribStatus,
                    takeover,
                    loanThisCycle:   r2(loan),
                    loanRate,
                    missedPrem,
                    latePenaltyInt:  penalty,
                    repaymentPaid:   repaid,
                    interestCharged: isClosed,
                });
                console.log(
                    `  Entry: ${MEMBERS[mi].fullName.padEnd(12)}` +
                    ` | take=${String(takeover).padStart(8)}` +
                    ` | loan=${String(r2(loan)).padStart(6)}` +
                    ` | int=${String(entry.interest).padStart(6)}` +
                    ` | carr=${String(entry.carriedInterest).padStart(7)}` +
                    ` | total=${String(entry.total).padStart(9)}` +
                    ` | repaid=${repaid}`
                );
            }

            // Chain forward: next cycle's takeover = this cycle's net balance.
            carried[mi] = r2((entry.total ?? 0) - (entry.repaymentPaid ?? 0));
        }
    }

    console.log('\n✅  Seed complete. (Open the June cycle from the app when ready.)');
    process.exit(0);
}

seed().catch(err => {
    console.error('❌  Seed failed:', err.message);
    process.exit(1);
});
