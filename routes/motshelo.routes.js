'use strict';
const router      = require('express').Router();
const auth        = require('../middleware/auth');
const dashboard   = require('../controller/dashboardController');
const group       = require('../controller/groupController');
const contributor = require('../controller/contributorController');
const account     = require('../controller/accountController');
const outsider    = require('../controller/outsiderController');
const loan        = require('../controller/loanController');
const cycle       = require('../controller/cycleController');
const settlement  = require('../controller/settlementController');

router.use(auth);

// Dashboard
router.get('/dashboard/members', dashboard.memberBreakdown);
router.get('/dashboard', dashboard.summary);

// Group config
router.get('/group',  group.getGroup);
router.put('/group',  group.updateGroup);

// Contributors
router.get('/contributors',     contributor.list);
router.post('/contributors',    contributor.create);
router.get('/contributors/:id', contributor.get);
router.put('/contributors/:id', contributor.update);
router.delete('/contributors/:id', contributor.deactivate);

// Accounts
router.get('/accounts',                              account.list);
router.post('/accounts',                             account.create);
router.get('/accounts/:id',                          account.get);
router.put('/accounts/:id',                          account.update);
router.get('/accounts/:id/contributions',            account.listContributions);
router.post('/accounts/:id/contributions',           account.recordContribution);
router.post('/accounts/:id/contributions/miss',      account.markMissed);
router.post('/accounts/:id/backfill-cycles',         account.backfillCycles);
router.get('/accounts/:id/entries',                  account.getAccountEntries);

// Outsiders
router.get('/outsiders',      outsider.list);
router.post('/outsiders',     outsider.create);
router.get('/outsiders/:id',  outsider.get);
router.put('/outsiders/:id',  outsider.update);
router.delete('/outsiders/:id', outsider.deactivate);

// Loans
router.get('/loans',               loan.list);
router.post('/loans',              loan.create);
router.get('/loans/:id',           loan.get);
router.put('/loans/:id',           loan.update);
router.get('/loans/:id/repayments',  loan.listRepayments);
router.post('/loans/:id/repayments', loan.addRepayment);

// Cycles
router.get('/cycles',                           cycle.list);
router.get('/cycles/current',                   cycle.getCurrent);
router.post('/cycles/open',                     cycle.open);
router.post('/cycles/repair',                   cycle.repair);
router.get('/cycles/:id/entries',               cycle.getEntries);
router.get('/cycles/:id/attribution',           cycle.getAttribution);
router.get('/cycles/:id/ledger',                cycle.getCycleLedger);
router.post('/cycles/:id/sync',                 cycle.sync);
router.post('/cycles/:id/close',                cycle.close);
router.patch('/cycles/:id/bulk-contributions',  cycle.bulkContributions);
router.patch('/cycles/entries/:entryId',        cycle.updateEntry);

// Year settlements
router.post('/settlements/preview',                  settlement.preview);
router.post('/settlements/confirm',                  settlement.confirm);
router.post('/settlements/walkaway',                 settlement.walkaway);
router.post('/settlements/walkaway/contributor',     settlement.walkawayContributor);
router.get('/settlements/:accountId',                settlement.listForAccount);

module.exports = router;
