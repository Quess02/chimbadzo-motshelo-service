const crypto = require('crypto');
const { env } = require('../config');

// Derive a 32-byte key from JWT_REFRESH_SECRET
function getKey() {
  const secret = env.JWT_REFRESH_SECRET || process.env.JWT_REFRESH_SECRET || 'default_jwt_refresh_secret';
  return crypto.createHash('sha256').update(String(secret)).digest();
}

function encrypt(text) {
  const iv = crypto.randomBytes(12); // GCM recommended 12 bytes IV
  const key = getKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Pack as base64 iv:tag:ciphertext
  return `${iv.toString('base64')}.${tag.toString('base64')}.${enc.toString('base64')}`;
}

function decrypt(packed) {
  const [ivB64, tagB64, dataB64] = String(packed).split('.');
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const data = Buffer.from(dataB64, 'base64');
  const key = getKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const dec = Buffer.concat([decipher.update(data), decipher.final()]);
  return dec.toString('utf8');
}

module.exports = { encrypt, decrypt };
