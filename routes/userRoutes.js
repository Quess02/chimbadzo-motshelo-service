const express = require('express');
const rateLimit = require('express-rate-limit');
const { env } = require('../config');
const auth = require('../middleware/auth');
const userCtrl = require('../controller/userController');

const router = express.Router();

const limiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
});

router.use(auth);

router.get('/profile', limiter, userCtrl.getProfile);
router.put('/profile', limiter, userCtrl.updateProfile);
router.get('/security', limiter, userCtrl.getSecurity);
router.delete('/device/:id', limiter, userCtrl.deleteDevice);

module.exports = router;
