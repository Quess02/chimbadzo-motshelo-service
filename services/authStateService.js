const { getRedis } = require('../config/redis');
const ms = require('ms');

const OTP_TTL_SEC = 10 * 60; // 10 minutes
const LOCK_TTL_SEC = 15 * 60; // 15 minutes
const FAILED_TTL_SEC = 15 * 60; // keep failed attempts window 15 mins

function otpKey(email, purpose) {
  return `otp:${purpose}:${email.toLowerCase()}`;
}
function failedKey(email) {
  return `failed:${email.toLowerCase()}`;
}
function lockKey(email) {
  return `lock:${email.toLowerCase()}`;
}

async function setOtp(email, purpose, code, ttlSec = OTP_TTL_SEC) {
  const redis = getRedis();
  await redis.set(otpKey(email, purpose), code, 'EX', ttlSec);
}

async function verifyOtp(email, purpose, code) {
  const redis = getRedis();
  const key = otpKey(email, purpose);
  const val = await redis.get(key);
  if (!val) return false;
  if (val !== code) return false;
  await redis.del(key);
  return true;
}

async function incrementFailed(email) {
  const redis = getRedis();
  const key = failedKey(email);
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, FAILED_TTL_SEC);
  }
  return count;
}

async function getFailed(email) {
  const redis = getRedis();
  const val = await redis.get(failedKey(email));
  return parseInt(val || '0', 10);
}

async function resetFailed(email) {
  const redis = getRedis();
  await redis.del(failedKey(email));
}

async function isLocked(email) {
  const redis = getRedis();
  const ttl = await redis.ttl(lockKey(email));
  // if key exists, ttl >= 0 (or -1 no expiry, -2 no key)
  if (ttl === -2) return { locked: false, ttl: 0 };
  const exists = await redis.get(lockKey(email));
  return { locked: !!exists, ttl: ttl > 0 ? ttl : LOCK_TTL_SEC };
}

async function lockAccount(email, ttlSec = LOCK_TTL_SEC) {
  const redis = getRedis();
  await redis.set(lockKey(email), '1', 'EX', ttlSec);
}

async function unlockAccount(email) {
  const redis = getRedis();
  await redis.del(lockKey(email));
}

async function revokeAllRefreshTokens(userId) {
  const redis = getRedis();
  const pattern = `refresh:${userId}:*`;
  const keys = await redis.keys(pattern);
  if (keys && keys.length) {
    await redis.del(...keys);
  }
  return keys.length || 0;
}

async function listSessions(userId) {
  const redis = getRedis();
  const pattern = `refresh:${userId}:*`;
  const keys = await redis.keys(pattern);
  return keys.map(k => k.split(':')[2]).filter(Boolean);
}

async function revokeSession(userId, jti) {
  const redis = getRedis();
  const key = `refresh:${userId}:${jti}`;
  const res = await redis.del(key);
  return res > 0;
}

module.exports = {
  setOtp,
  verifyOtp,
  incrementFailed,
  getFailed,
  resetFailed,
  isLocked,
  lockAccount,
  unlockAccount,
  revokeAllRefreshTokens,
  listSessions,
  revokeSession,
};
