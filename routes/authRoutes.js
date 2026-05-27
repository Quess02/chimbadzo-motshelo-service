const express = require('express');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const { env } = require('../config');
const auth = require('../middleware/auth');
const ctrl = require('../controller/authController');

const router = express.Router();

const limiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
});

router.use(cookieParser());

// Registration and email verification
router.post('/register', limiter, ctrl.register);
router.post('/verify-email', limiter, ctrl.verifyEmail);

// Login and OTP verification
router.post('/login', limiter, ctrl.login);
router.post('/verify-login', limiter, ctrl.verifyLoginOtp);

// Tokens
router.post('/refresh', ctrl.refresh);
router.post('/logout', ctrl.logout);

// Password management
router.post('/change-password', auth, limiter, ctrl.changePassword);
router.post('/request-reset', limiter, ctrl.requestReset);
router.post('/verify-reset', limiter, ctrl.verifyReset);

// Account status
router.post('/deactivate', auth, limiter, ctrl.deactivate);
router.post('/reactivate', limiter, ctrl.reactivate);

// 2FA management
//router.post('/2fa/setup', auth, ctrl.setup2FA);
//router.post('/2fa/verify', auth, ctrl.verify2FA);
router.post('/2fa/enable', auth, ctrl.enable2FA);
router.post('/2fa/disable', auth, ctrl.disable2FA);

//OTP resend
router.post('/send-otp', limiter, ctrl.sendOTP);
router.post('/verify-otp', limiter, ctrl.verifyOtp);

// Basic self endpoint
router.get('/me', auth, (req, res) => res.json({ userId: req.user.sub }));

module.exports = router;
