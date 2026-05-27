const jwt = require('jsonwebtoken');
const { env } = require('../config');
const { isBlacklisted } = require('../services/tokenService');

module.exports = async function auth(req, res, next) {
    // Gateway injects X-User as base64-encoded JSON payload
    const xUser = req.headers['x-user'];
    if (xUser) {
        try {
            req.user = JSON.parse(Buffer.from(xUser, 'base64').toString('utf8'));
            return next();
        } catch {
            return res.status(401).json({ status: false, message: 'Invalid X-User header' });
        }
    }

    // Direct Bearer JWT (dev / non-gateway)
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) return res.status(401).json({ status: false, message: 'No token provided' });

    try {
        const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
        if (decoded.jti && (await isBlacklisted(decoded.jti))) {
            return res.status(401).json({ status: false, message: 'Token revoked' });
        }
        req.user = decoded;
        next();
    } catch {
        res.status(401).json({ status: false, message: 'Invalid or expired token' });
    }
};
