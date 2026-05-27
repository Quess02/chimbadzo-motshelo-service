const express = require('express');
const rateLimit = require('express-rate-limit');
const { env } = require('../config');
const auth = require('../middleware/auth');
const admin = require('../middleware/admin');
const adminCtrl = require('../controller/adminController');

const router = express.Router();

const limiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
});

router.use(auth, admin);

router.get('/users', limiter, adminCtrl.listUsers);
router.post('/users/:id/deactivate', limiter, adminCtrl.deactivateUser);
router.post('/users/:id/reactivate', limiter, adminCtrl.reactivateUser);
router.post('/users/:id/unlock', limiter, adminCtrl.unlockUser);
router.get('/users/:id/failed-attempts', limiter, adminCtrl.failedAttempts);
router.post('/users/:id/force-reset', limiter, adminCtrl.forceReset);

module.exports = router;
