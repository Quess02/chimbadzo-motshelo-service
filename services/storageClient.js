'use strict'

const { post } = require('./commonClient')

async function uploadBuffer(key, buffer, contentType = 'application/pdf') {
    const res = await post('/internal/storage/upload', {
        key,
        buffer: buffer.toString('base64'),
        contentType,
    })
    if (res.status !== 200 && res.status !== 201) {
        throw new Error(`Storage upload failed (${res.status}): ${res.body?.message || res.body}`)
    }
    return res.body.data
}

async function getPresignedUrl(key, expiresIn = 3600) {
    const res = await post('/internal/storage/presign', { key, expiresIn })
    if (res.status !== 200) {
        throw new Error(`Presign failed (${res.status}): ${res.body?.message || res.body}`)
    }
    return res.body.data.url
}

module.exports = { uploadBuffer, getPresignedUrl }
