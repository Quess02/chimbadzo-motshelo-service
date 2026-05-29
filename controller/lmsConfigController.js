'use strict'
const LmsConfig = require('../model/LmsConfig')

const ok   = (res, data, status = 200) => res.status(status).json({ status: true, data })
const fail = (res, message, status = 400) => res.status(status).json({ status: false, message })

async function getConfig(req, res) {
    try {
        const config = await LmsConfig.getConfig()
        ok(res, config)
    } catch (e) { fail(res, e.message, 500) }
}

async function updateConfig(req, res) {
    try {
        const allowed = [
            'interestRate', 'cycleDays', 'overdueGraceDays',
            'commissionRate', 'defaultCommissionModel', 'currency',
        ]
        const update = {}
        allowed.forEach((k) => { if (req.body[k] !== undefined) update[k] = req.body[k] })

        const config = await LmsConfig.findOneAndUpdate(
            {},
            { $set: update },
            { new: true, upsert: true, runValidators: true }
        )
        ok(res, config)
    } catch (e) { fail(res, e.message, 500) }
}

module.exports = { getConfig, updateConfig }
