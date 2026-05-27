'use strict'

const { post } = require('./commonClient')

function generateOTP(length = 6) {
    return ('' + Math.floor(Math.random() * 10 ** length)).padStart(length, '0')
}

async function sendEmailOtp(to, subject, otp) {
    const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;">
      <h2 style="color:#14532d;">Mugariro</h2>
      <p>${subject}</p>
      <p>Your one-time verification code is:</p>
      <div style="background:#f0fdf4;border-radius:8px;padding:24px;text-align:center;margin:20px 0;">
        <span style="font-size:40px;font-weight:bold;letter-spacing:12px;color:#14532d;">${otp}</span>
      </div>
      <p style="color:#6b7280;font-size:13px;">This code expires in 10 minutes. Do not share it with anyone.</p>
    </div>`

    const text = `${subject}\n\nYour verification code: ${otp}\nExpires in 10 minutes.`

    try {
        console.log(`[EMAIL] To: ${to} | Subject: ${subject} | OTP: ${otp}`)
        const res = await post('/internal/email/send', { to, subject, html, text })
        if (res.status >= 200 && res.status < 300) return true
        console.warn(`[emailService] Common Service returned ${res.status}`)
        return false
    } catch (err) {
        console.warn(`[emailService] Failed to reach Common Service: ${err.message}`)
        console.log(`[EMAIL FALLBACK] To: ${to} | Subject: ${subject} | OTP: ${otp}`)
        return false
    }
}

module.exports = { generateOTP, sendEmailOtp }
