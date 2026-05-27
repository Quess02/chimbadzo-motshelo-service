'use strict'

const http  = require('http')
const https = require('https')

/**
 * Lightweight internal HTTP client for calling the Common Service.
 * Uses only Node built-ins — no extra dependencies.
 */
function post(path, body) {
    return new Promise((resolve, reject) => {
        const baseUrl = process.env.COMMON_SERVICE_URL || 'http://localhost:3013'
        const apiKey  = process.env.INTERNAL_API_KEY   || ''
        const payload = JSON.stringify(body)

        const url    = new URL(path, baseUrl)
        const client = url.protocol === 'https:' ? https : http

        const req = client.request(
            {
                hostname: url.hostname,
                port:     url.port || (url.protocol === 'https:' ? 443 : 80),
                path:     url.pathname,
                method:   'POST',
                headers: {
                    'Content-Type':   'application/json',
                    'Content-Length': Buffer.byteLength(payload),
                    'x-api-key':      apiKey,
                },
            },
            (res) => {
                let data = ''
                res.on('data', chunk => { data += chunk })
                res.on('end', () => {
                    try { resolve({ status: res.statusCode, body: JSON.parse(data) }) }
                    catch { resolve({ status: res.statusCode, body: data }) }
                })
            }
        )

        req.on('error', reject)
        req.write(payload)
        req.end()
    })
}

module.exports = { post }
