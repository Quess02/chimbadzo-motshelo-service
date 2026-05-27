const jwt = require('jsonwebtoken');
const { env } = require('../config');
const { getRedis } = require('../config/redis');
const ms = require('ms');
const uuidv4 = require('uuid/v4');

function signAccessToken(payload) {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: env.ACCESS_TOKEN_TTL });
}

function generateRefreshTokenPayload(userId) {
  return { sub: userId, jti: uuidv4() };
}

function signRefreshToken(payload) {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, { expiresIn: env.REFRESH_TOKEN_TTL });
}

async function storeRefreshToken(userId, jti, ttlStr) {
  const redis = getRedis();
  const ttlSec = Math.ceil(ms(ttlStr || env.REFRESH_TOKEN_TTL) / 1000);
  await redis.set(`refresh:${userId}:${jti}`, '1', 'EX', ttlSec);
}

async function revokeRefreshToken(userId, jti) {
  const redis = getRedis();
  await redis.del(`refresh:${userId}:${jti}`);
}

async function isRefreshTokenValid(userId, jti) {
  const redis = getRedis();
  const exists = await redis.get(`refresh:${userId}:${jti}`);
  return !!exists;
}

async function blacklistAccessToken(jti, ttlSec) {
  const redis = getRedis();
  await redis.set(`blacklist:${jti}`, '1', 'EX', ttlSec);
}

async function isBlacklisted(jti) {
  const redis = getRedis();
  const v = await redis.get(`blacklist:${jti}`);
  return !!v;
}

module.exports = {
  signAccessToken,
  signRefreshToken,
  generateRefreshTokenPayload,
  storeRefreshToken,
  revokeRefreshToken,
  isRefreshTokenValid,
  blacklistAccessToken,
  isBlacklisted,
};
