const speakeasy = require('speakeasy');
const qrcode = require('qrcode');

function generateSecret(email, issuer = 'CashLoanAuth') {
  const secret = speakeasy.generateSecret({ name: `${issuer}:${email}` });
  return secret; // contains ascii, hex, base32, otpauth_url
}

async function generateQRCode(otpauthUrl) {
  return await qrcode.toDataURL(otpauthUrl);
}

function verifyTOTP(token, base32Secret) {
  return speakeasy.totp.verify({ secret: base32Secret, encoding: 'base32', token, window: 1 });
}

module.exports = { generateSecret, generateQRCode, verifyTOTP };
