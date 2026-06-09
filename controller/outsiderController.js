'use strict';
const asyncHandler  = require('../utils/asyncHandler');
const Outsider      = require('../model/Outsider');
const Contributor   = require('../model/Contributor');
const Loan          = require('../model/Loan');

// GET /api/v1/motshelo/outsiders
exports.list = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, search, isActive, linkedContributor } = req.query;
    const filter = {};
    if (search) filter.$or = [
        { fullName: new RegExp(search, 'i') },
        { cellNumber: new RegExp(search, 'i') },
    ];
    if (isActive !== undefined) filter.isActive = isActive === 'true';
    if (linkedContributor) filter.linkedContributor = linkedContributor;

    const total     = await Outsider.countDocuments(filter);
    const outsiders = await Outsider.find(filter)
        .populate('linkedContributor', 'fullName cellNumber')
        .sort({ fullName: 1 })
        .skip((page - 1) * limit)
        .limit(Number(limit));

    res.json({ status: true, data: outsiders, total, page: Number(page), limit: Number(limit) });
});

// GET /api/v1/motshelo/outsiders/:id
exports.get = asyncHandler(async (req, res) => {
    const outsider = await Outsider.findById(req.params.id)
        .populate('linkedContributor', 'fullName cellNumber');
    if (!outsider) return res.status(404).json({ status: false, message: 'Outsider not found' });

    const activeLoans     = await Loan.find({ outsider: outsider._id, status: 'active' });
    const totalOutstanding = activeLoans.reduce((s, l) => s + l.balanceOutstanding, 0);

    res.json({ status: true, data: { outsider, activeLoans, totalOutstanding } });
});

// POST /api/v1/motshelo/outsiders
exports.create = asyncHandler(async (req, res) => {
    const { fullName, cellNumber, idNumber, email, dateOfBirth, linkedContributor, customRate, notes } = req.body;
    if (!fullName || !cellNumber || !linkedContributor) {
        return res.status(400).json({ status: false, message: 'fullName, cellNumber, and linkedContributor are required' });
    }
    const contrib = await Contributor.findById(linkedContributor);
    if (!contrib) return res.status(404).json({ status: false, message: 'Contributor not found' });

    const outsider = await Outsider.create({ fullName, cellNumber, idNumber, email, dateOfBirth, linkedContributor, customRate, notes });
    res.status(201).json({ status: true, data: outsider });
});

// PUT /api/v1/motshelo/outsiders/:id
exports.update = asyncHandler(async (req, res) => {
    const outsider = await Outsider.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!outsider) return res.status(404).json({ status: false, message: 'Outsider not found' });
    res.json({ status: true, data: outsider });
});

// DELETE /api/v1/motshelo/outsiders/:id (soft)
exports.deactivate = asyncHandler(async (req, res) => {
    const outsider = await Outsider.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
    if (!outsider) return res.status(404).json({ status: false, message: 'Outsider not found' });
    res.json({ status: true, message: 'Outsider deactivated', data: outsider });
});
