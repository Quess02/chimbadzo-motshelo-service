'use strict';

/**
 * Lightweight HTTP client for calling the shared Common Service internal API.
 */

const COMMON_BASE = () =>
    (process.env.COMMON_SERVICE_URL || 'http://localhost:3002').replace(/\/$/, '');

const INTERNAL_KEY = () => process.env.INTERNAL_API_KEY || '';

async function _request(method, path, body) {
    const url = `${COMMON_BASE()}${path}`;
    const headers = {
        'Content-Type': 'application/json',
        'x-api-key': INTERNAL_KEY(),
    };
    const init = { method, headers };
    if (body !== undefined) init.body = JSON.stringify(body);

    const res = await fetch(url, init);
    let json;
    try { json = await res.json(); } catch { json = null; }
    return { status: res.status, body: json };
}

const post = (path, body) => _request('POST', path, body);
const get  = (path)       => _request('GET',  path);

module.exports = { post, get };
