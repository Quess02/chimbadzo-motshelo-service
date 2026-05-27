'use strict'
const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3')
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner')

const r2 = new S3Client({
    region: 'auto',
    endpoint: process.env.STORAGE_ENDPOINT,
    credentials: {
        accessKeyId: process.env.STORAGE_ACCESS_KEY,
        secretAccessKey: process.env.STORAGE_SECRET_KEY,
    },
    forcePathStyle: false,
})

function bucket() {
    const b = process.env.STORAGE_BUCKET
    if (!b) throw new Error('STORAGE_BUCKET env var is not set')
    return b
}

async function uploadBuffer(key, buffer, contentType = 'application/pdf') {
    await r2.send(new PutObjectCommand({
        Bucket: bucket(),
        Key: key,
        Body: buffer,
        ContentType: contentType,
    }))
}

async function getPresignedUrl(key, expiresIn = 3600) {
    return getSignedUrl(r2, new GetObjectCommand({
        Bucket: bucket(),
        Key: key,
    }), { expiresIn })
}

module.exports = { uploadBuffer, getPresignedUrl }
