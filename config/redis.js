const Redis = require('ioredis');
const { env } = require('./index');

let redis;
function getRedis() {
  if (!redis) {
    redis = new Redis(env.REDIS_URL);
  }
  return redis;
}

module.exports = { getRedis };
