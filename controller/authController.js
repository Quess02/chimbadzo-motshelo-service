const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const ms = require('ms');
const User = require('../model/User');
const {
    registerSchema,
    loginSchema,
    verifyEmailSchema,
    verifyOtpSchema,
    changePasswordSchema,
    requestResetSchema,
    verifyResetSchema,
    reactivateSchema,
    sendOTPSchema,
} = require('../utils/validators');
const {
    signAccessToken,
    signRefreshToken,
    generateRefreshTokenPayload,
    storeRefreshToken,
    isRefreshTokenValid,
    revokeRefreshToken
} = require('../services/tokenService');
const {env} = require('../config');
const {generateSecret, generateQRCode, verifyTOTP} = require('../services/twoFAService');
const {generateOTP, sendEmailOtp} = require('../services/emailService');
const {encrypt, decrypt} = require('../services/cryptoService');
const {
    setOtp,
    verifyOtp,
    incrementFailed,
    getFailed,
    resetFailed,
    isLocked,
    lockAccount,
    revokeAllRefreshTokens
} = require('../services/authStateService');

// Helper to set refresh token cookie
function setRefreshCookie(res, token) {
    const cookieOpts = {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        path: '/api/v1/auth/refresh',
        maxAge: ms(env.REFRESH_TOKEN_TTL)
    };
    if (env.COOKIE_DOMAIN) cookieOpts.domain = env.COOKIE_DOMAIN;
    res.cookie('refreshToken', token, cookieOpts);
}

module.exports.register = async (req, res) => {
    try {
        const {value, error} = registerSchema.validate(req.body);
        if (error) return res.status(400).json({error: error.message});
        const {email, password} = value;

        const existing = await User.findOne({email});
        if (existing) return res.status(409).json(
            {
                status: false,
                message: 'Email already exist',
                error: 'Email already exist',
                errorType: 'USER_EXISTS'
            });

        const passwordHash = await bcrypt.hash(password, 12);
        const user = await User.create({
            email,
            passwordHash,
            emailVerified: false,
            status: 'active'
        });

        const otp = generateOTP();
        await setOtp(email, 'verify-email', otp);
        await sendEmailOtp(email, 'Verify your email', otp);

        res.status(201).json({
            data: {
                id: user._id,
                email: user.email,
                authority: user.authority,
                emailVerified: user.emailVerified
            },
            status: true,
            message: 'Registration successful. Please verify your email with the OTP sent.'
        });
    } catch (e) {
        res.status(500).json(
            {
                status: false,
                message: e.message || "Internal Server Error",
                error: e.message || "Internal Server Error",
                errorType: 'INTERNAL_SERVER_ERROR'
            });
    }
};

module.exports.verifyEmail = async (req, res) => {
    try {
        const {value, error} = verifyEmailSchema.validate(req.body);
        if (error) return res.status(400).json(
            {
                status: false,
                message: error.message,
                error: error.message
            });
        const {email, otp} = value;
        const user = await User.findOne({email});
        if (!user) return res.status(404).json(
            {
                status: false,
                message: 'User not found',
                error: 'User not found'
            }
        );
        if (user.emailVerified) {
            return res.status(200).json({
                status: false,
                message: 'Email already verified',
                error: 'Email already verified',
                errorType: 'EMAIL_ALREADY_EXISTS'
            });
        }


        const ok = await verifyOtp(email, 'verify-email', otp);
        if (!ok) return res.status(400).json(
            {
                status: false,
                message: 'Invalid or expired OTP',
                error: 'Invalid or expired OTP'
            });

        user.emailVerified = true;
        await user.save();
        return res.status(200).json(
            {
                status: true,
                message: 'Email verified successfully'
            });
    } catch (e) {
        res.status(500).json({status: false, error: 'Verification failed', message: e.message});
    }
};

module.exports.login = async (req, res) => {
    try {
        const {value, error} = loginSchema.validate(req.body);
        if (error) return res.status(400).json({error: error.message});

        const {email, password, totp} = value;
        const user = await User.findOne({email});
        if (!user) return res.status(401).json(
            {
                status: false,
                message: 'Invalid email or password',
                error: 'Invalid credentials',
                errorType: 'INVALID_CREDENTIALS'
            }
        );
        if (!user.emailVerified) {
            const otp = generateOTP();
            await setOtp(email, 'verify-email', otp);
            await sendEmailOtp(email, 'Verify your email', otp);
            return res.status(403).json({
                status: false,
                message: 'Email not verified. Verification OTP sent to your email.',
                error: 'Email not verified',
                errorType: 'UNVERIFIED_EMAIL',
                hint: 'VERIFY_EMAIL_OTP_SENT'
            });
        }
        if (user.status !== 'active') return res.status(403).json(
            {
                status: false,
                message: 'Account is deactivated',
                error: 'Account is deactivated',
                errorType: 'ACCOUNT_DEACTIVATED'
            });

        const lock = await isLocked(email);
        if (lock.locked) {
            return res.status(423).json({
                status: false,
                message: 'Your account has been locked',
                error: 'Account locked',
                errorType: 'ACCOUNT_LOCKED',
                ttl: lock.ttl
            });
        }

        const ok = await bcrypt.compare(password, user.passwordHash);
        if (!ok) {
            const attempts = await incrementFailed(email);
            if (attempts >= 5) {
                await lockAccount(email);
                return res.status(423).json(
                    {
                        status: false,
                        message: 'Account locked due to too many failed attempts. Try again later.',
                        error: 'Account locked',
                        errorType: 'ACCOUNT_LOCKED',

                    });
            }
            return res.status(401).json({
                message: 'Invalid email or password',
                error: 'Invalid credentials',
                errorType: 'INVALID_CREDENTIALS',
                attempts
            });
        }

        await resetFailed(email);

        if (user.twoFA.enabled) {
            if (totp) {
                try {
                    const base32 = decrypt(user.twoFA.secret);
                    const valid = verifyTOTP(totp, base32);
                    if (!valid) return res.status(401).json({error: 'Invalid 2FA code'});
                } catch (err) {
                    return res.status(500).json({error: '2FA validation error', details: err.message});
                }
            } else {
                const otp = generateOTP();
                await setOtp(email, 'login', otp);
                await sendEmailOtp(email, 'Your login OTP', otp);
                return res.json({status: 'OTP_REQUIRED', message: 'Login OTP sent to your email'});
            }
        }

        const payload = {sub: user._id.toString()};
        const accessToken = signAccessToken(payload);
        const rtPayload = generateRefreshTokenPayload(user._id.toString());
        const refreshToken = signRefreshToken(rtPayload);
        await storeRefreshToken(user._id.toString(), rtPayload.jti);

        setRefreshCookie(res, refreshToken);
        res.json(
            {
                status: true,
                message: 'Login successful',
                accessToken,
                user: {
                    id: user._id,
                    email: user.email,
                    emailVerified: user.emailVerified,
                    twoFAEnabled: user.twoFA.enabled,
                    profile: {
                        firstName: user.profile.firstName,
                        lastName: user.profile.lastName,
                        country: user.profile.country,
                        address: user.profile.address,
                        city: user.profile.city,
                        postalCode: user.profile.postalCode,
                        dialCode: user.profile.dialCode,
                        phoneNumber: user.profile.phoneNumber,
                        email: user.email
                    },
                    authority: user.authority
                }
            });
    } catch (e) {
        res.status(500).json({
            status: false,
            error: 'Login failed',
            message: e.message,
            errorType: 'INTERNAL_SERVER_ERROR',
        });
    }
};

module.exports.verifyLoginOtp = async (req, res) => {
    try {
        const {value, error} = verifyOtpSchema.validate(req.body);
        if (error) return res.status(400).json({error: error.message});
        const {email, otp} = value;

        const user = await User.findOne({email});
        if (!user) return res.status(404).json({error: 'User not found'});
        if (user.status !== 'active') return res.status(403).json({error: 'Account is deactivated'});

        const ok = await verifyOtp(email, 'login', otp);
        if (!ok) return res.status(400).json({error: 'Invalid or expired OTP'});

        const payload = {sub: user._id.toString()};
        const accessToken = signAccessToken(payload);
        const rtPayload = generateRefreshTokenPayload(user._id.toString());
        const refreshToken = signRefreshToken(rtPayload);
        await storeRefreshToken(user._id.toString(), rtPayload.jti);

        setRefreshCookie(res, refreshToken);
        res.json({accessToken, user: {id: user._id, email: user.email, twoFAEnabled: user.twoFA.enabled}});
    } catch (e) {
        res.status(500).json({error: 'OTP verification failed', details: e.message});
    }
};

module.exports.refresh = async (req, res) => {
    try {
        const token = req.cookies.refreshToken || req.body.refreshToken;
        if (!token) return res.status(401).json({error: 'No refresh token'});
        let decoded;
        try {
            decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
        } catch (e) {
            return res.status(401).json({error: 'Invalid refresh token'});
        }
        const {sub: userId, jti} = decoded;
        const valid = await isRefreshTokenValid(userId, jti);
        if (!valid) return res.status(401).json({error: 'Refresh token revoked'});

        // rotate
        await revokeRefreshToken(userId, jti);
        const newPayload = generateRefreshTokenPayload(userId);
        const newRefreshToken = signRefreshToken(newPayload);
        await storeRefreshToken(userId, newPayload.jti);

        const accessToken = signAccessToken({sub: userId});

        setRefreshCookie(res, newRefreshToken);
        res.json({accessToken});
    } catch (e) {
        res.status(500).json({error: 'Refresh failed', details: e.message});
    }
};

module.exports.logout = async (req, res) => {
    try {
        const token = req.cookies.refreshToken || req.body.refreshToken;
        if (token) {
            try {
                const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
                await revokeRefreshToken(decoded.sub, decoded.jti);
            } catch {
            }
        }
        res.clearCookie('refreshToken', {path: '/api/v1/auth/refresh'});
        res.status(204).send();
    } catch (e) {
        res.status(500).json({error: 'Logout failed', details: e.message});
    }
};

module.exports.changePassword = async (req, res) => {
    try {
        const {value, error} = changePasswordSchema.validate(req.body);
        if (error) return res.status(400).json({error: error.message});
        const userId = req.user.sub;
        const user = await User.findById(userId);
        if (!user) return res.status(404).json({error: 'User not found'});

        const ok = await bcrypt.compare(value.oldPassword, user.passwordHash);
        if (!ok) return res.status(401).json({error: 'Old password incorrect'});

        user.passwordHash = await bcrypt.hash(value.newPassword, 12);
        await user.save();

        await revokeAllRefreshTokens(userId);
        res.clearCookie('refreshToken', {path: '/api/v1/auth/refresh'});
        res.json({success: true});
    } catch (e) {
        res.status(500).json({error: 'Change password failed', details: e.message});
    }
};

module.exports.requestReset = async (req, res) => {
    try {
        const {value, error} = requestResetSchema.validate(req.body);
        if (error) return res.status(400).json({error: error.message});
        const {email} = value;
        const user = await User.findOne({email});
        if (!user) return res.status(200).json({success: true}); // do not leak

        const otp = generateOTP();
        await setOtp(email, 'reset', otp);
        await sendEmailOtp(email, 'Password reset OTP', otp);
        res.json({success: true});
    } catch (e) {
        res.status(500).json({error: 'Request reset failed', details: e.message});
    }
};

module.exports.verifyReset = async (req, res) => {
    try {
        const {value, error} = verifyResetSchema.validate(req.body);
        if (error) return res.status(400).json({error: error.message});
        const {email, otp, newPassword} = value;

        const user = await User.findOne({email});
        if (!user) return res.status(404).json({error: 'User not found'});

        const ok = await verifyOtp(email, 'reset', otp);
        if (!ok) return res.status(400).json({error: 'Invalid or expired OTP'});

        user.passwordHash = await bcrypt.hash(newPassword, 12);
        await user.save();

        await revokeAllRefreshTokens(user._id.toString());
        res.clearCookie('refreshToken', {path: '/api/v1/auth/refresh'});
        res.json({success: true});
    } catch (e) {
        res.status(500).json({error: 'Verify reset failed', details: e.message});
    }
};

module.exports.deactivate = async (req, res) => {
    try {
        const userId = req.user.sub;
        const user = await User.findById(userId);
        if (!user) return res.status(404).json({error: 'User not found'});
        user.status = 'deactivated';
        await user.save();

        await revokeAllRefreshTokens(userId);
        res.clearCookie('refreshToken', {path: '/api/v1/auth/refresh'});

        // Send reactivation OTP to verified email if available
        if (user.emailVerified) {
            const otp = generateOTP();
            await setOtp(user.email, 'reactivate', otp);
            await sendEmailOtp(user.email, 'Account Reactivation OTP', otp);
        }

        res.json({success: true});
    } catch (e) {
        res.status(500).json({error: 'Deactivate failed', details: e.message});
    }
};

module.exports.reactivate = async (req, res) => {
    try {
        const {value, error} = reactivateSchema.validate(req.body);
        if (error) return res.status(400).json({error: error.message});
        const {email, otp} = value;

        const user = await User.findOne({email});
        if (!user) return res.status(404).json({error: 'User not found'});

        const ok = await verifyOtp(email, 'reactivate', otp);
        if (!ok) return res.status(400).json({error: 'Invalid or expired OTP'});

        user.status = 'active';
        await user.save();

        res.json({success: true});
    } catch (e) {
        res.status(500).json({error: 'Reactivate failed', details: e.message});
    }
};

//to look it this later
module.exports.setup2FA = async (req, res) => {
    try {
        const userId = req.user.sub;
        const user = await User.findById(userId);
        if (!user) return res.status(404).json({error: 'User not found'});

        const secret = generateSecret(user.email);
        const qr = await generateQRCode(secret.otpauth_url);
        // Temporarily store secret in session-like cookie for verification step if not saving yet
        res.cookie('tmp2fa', secret.base32, {
            httpOnly: true,
            sameSite: 'lax',
            secure: env.COOKIE_SECURE,
            maxAge: 10 * 60 * 1000
        });
        res.json({otpauth_url: secret.otpauth_url, qr});
    } catch (e) {
        res.status(500).json({error: '2FA setup failed', details: e.message});
    }
};
module.exports.verify2FA = async (req, res) => {
    try {
        const userId = req.user.sub;
        const {token} = req.body;
        const tmpSecret = req.cookies.tmp2fa;
        if (!tmpSecret) return res.status(400).json({error: 'No 2FA setup in progress'});
        const ok = verifyTOTP(token, tmpSecret);
        if (!ok) return res.status(400).json({error: 'Invalid 2FA token'});

        await User.findByIdAndUpdate(userId, {$set: {'twoFA.enabled': true, 'twoFA.secret': encrypt(tmpSecret)}});
        res.clearCookie('tmp2fa');
        res.json({success: true});
    } catch (e) {
        res.status(500).json({error: '2FA verification failed', details: e.message});
    }
};

module.exports.enable2FA = async (req, res) => {
    try {
        const userId = req.user.sub;
        await User.findByIdAndUpdate(userId, {$set: {'twoFA.enabled': true}, $unset: {'twoFA.secret': ''}});
        res.status(200).json({status: true, message: '2-Factor Authentication enabled successfully'});
    } catch (e) {
        res.status(500).json({status:false, errorType:'INTERNAL_SERVER_ERROR', error: '2-Factor Authentication enable failed', message: e.message});
    }
};
module.exports.disable2FA = async (req, res) => {
    try {
        const userId = req.user.sub;
        await User.findByIdAndUpdate(userId, {$set: {'twoFA.enabled': true}, $unset: {'twoFA.secret': ''}});
        res.status(200).json({status: true, message: '2-Factor Authentication disabled successfully'});
    } catch (e) {
        res.status(500).json({status:false, errorType:'INTERNAL_SERVER_ERROR', error: '2-Factor Authentication enable failed', message: e.message});
    }
};

module.exports.sendOTP = async (req, res) => {
    try {
        const {value, error} = sendOTPSchema.validate(req.body);
        if (error) return res.status(400).json({
            status: false,
            message: error.message,
            error: error.message,
            errorType: 'VALIDATION_ERROR'
        });
        const {email, purpose} = value;
        const otp = generateOTP();
        await setOtp(email, purpose, otp);
        let subject = 'Verify your email';
        if (purpose === 'reset') {
            subject = 'Password reset OTP';
        } else if (purpose === 'reactivate') {
            subject = 'Account Reactivation OTP';
        } else if (purpose === 'login') {
            subject = 'Your login OTP';
        } else {
            subject = 'Verification Code';
        }
        await sendEmailOtp(email, subject, otp);
        res.status(200).json({
            status: true,
            message: 'OTP sent successfully',
            error: null,
            errorType: null
        });
    } catch (e) {
        res.status(500).json({
                status: false,
                error: 'Internal Server Error',
                errorType: 'INTERNAL_SERVER_ERROR',
                message: e.message ?? 'Internal Server Error'
            }
        );
    }
};
module.exports.verifyOtp = async (req, res) => {
    try {
        const {value, error} = verifyOtpSchema.validate(req.body);
        if (error) return res.status(400).json(
            {
                status: false,
                errorType: 'VALIDATION_ERROR',
                error: error.message,
                message: error.message
            }
        );
        const {email, otp, purpose} = value;

        const user = await User.findOne({email});
        if (!user) return res.status(404).json(
            {
                status: false,
                errorType: 'USER_NOT_FOUND',
                error: 'User not found',
                message: 'User not found'
            }
        );

        const ok = await verifyOtp(email, purpose, otp);
        if (!ok) return res.status(400).json(
            {
                status: false,
                errorType: 'INVALID_OTP',
                error: 'Invalid or expired OTP',
                message: 'Invalid or expired OTP'
            });

        res.status(200).json({status: true, message: 'OTP Verified Successfully'});
    } catch (e) {
        res.status(500).json({
            status: false,
            errorType: 'INTERNAL_SERVER_ERROR',
            error: 'OTP verification failed',
            message: e.message
        });
    }
};

