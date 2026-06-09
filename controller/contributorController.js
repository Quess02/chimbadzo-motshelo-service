'use strict';
const asyncHandler  = require('../utils/asyncHandler');
const Contributor   = require('../model/Contributor');
const Account       = require('../model/Account');
const Outsider      = require('../model/Outsider');

// GET /api/v1/motshelo/contributors
exports.list = asyncHandler(async (req, res) => {
    const { page = 1, limit = 20, search, isActive } = req.query;
    const filter = {};
    if (search) filter.$or = [
        { fullName: new RegExp(search, 'i') },
        { cellNumber: new RegExp(search, 'i') },
    ];
    if (isActive !== undefined) filter.isActive = isActive === 'true';

    const total = await Contributor.countDocuments(filter);
    const contributors = await Contributor.find(filter)
        .sort({ fullName: 1 })
        .skip((page - 1) * limit)
        .limit(Number(limit));

    res.json({ status: true, data: contributors, total, page: Number(page), limit: Number(limit) });
});

// GET /api/v1/motshelo/contributors/:id
exports.get = asyncHandler(async (req, res) => {
    const contributor = await Contributor.findById(req.params.id);
    if (!contributor) return res.status(404).json({ status: false, message: 'Contributor not found' });
    const accounts  = await Account.find({ contributor: contributor._id });
    const outsiders = await Outsider.find({ linkedContributor: contributor._id });
    res.json({ status: true, data: { contributor, accounts, outsiders } });
});

// POST /api/v1/motshelo/contributors
exports.create = asyncHandler(async (req, res) => {
    const { fullName, cellNumber, idNumber, email, dateOfBirth, notes } = req.body;
    if (!fullName || !cellNumber) {
        return res.status(400).json({ status: false, message: 'fullName and cellNumber are required' });
    }
    const contributor = await Contributor.create({ fullName, cellNumber, idNumber, email, dateOfBirth, notes });
    res.status(201).json({ status: true, data: contributor });
});

// PUT /api/v1/motshelo/contributors/:id
exports.update = asyncHandler(async (req, res) => {
    const contributor = await Contributor.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!contributor) return res.status(404).json({ status: false, message: 'Contributor not found' });
    res.json({ status: true, data: contributor });
});

// DELETE /api/v1/motshelo/contributors/:id (soft delete)
exports.deactivate = asyncHandler(async (req, res) => {
    const contributor = await Contributor.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true });
    if (!contributor) return res.status(404).json({ status: false, message: 'Contributor not found' });
    res.json({ status: true, message: 'Contributor deactivated', data: contributor });
});
