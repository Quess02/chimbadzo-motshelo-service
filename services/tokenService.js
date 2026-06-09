'use strict';

const { getRedis } = require('../config/redis');

const BLACKLIST_PREFIX = 'bl:';

exports.blacklistToken = async (jti, ttlSeconds = 900) => {
    const redis = getRedis();
    await redis.set(`${BLACKLIST_PREFIX}${jti}`, '1', 'EX', ttlSeconds);
};

exports.isBlacklisted = async (jti) => {
    const redis = getRedis();
    const val = await redis.get(`${BLACKLIST_PREFIX}${jti}`);
    return val !== null;
};
