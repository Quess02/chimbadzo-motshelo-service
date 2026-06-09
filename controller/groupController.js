'use strict';
const asyncHandler = require('../utils/asyncHandler');
const Group        = require('../model/Group');

// GET /api/v1/motshelo/group — return first (or only) group config
exports.getGroup = asyncHandler(async (_req, res) => {
    let group = await Group.findOne({ isActive: true });
    if (!group) group = await Group.create({ name: 'Motshelo Group' });
    res.json({ status: true, data: group });
});

// PUT /api/v1/motshelo/group — update group config
exports.updateGroup = asyncHandler(async (req, res) => {
    let group = await Group.findOne({ isActive: true });
    if (!group) group = new Group({ name: 'Motshelo Group' });
    const allowed = [
        'name','monthlyContribution','contributorLoanRate','outsiderLoanRate',
        'penaltyRate','minInterestPerAccount','yearEndMonth','walkawayMethod','currency',
    ];
    for (const key of allowed) {
        if (req.body[key] !== undefined) group[key] = req.body[key];
    }
    await group.save();
    res.json({ status: true, data: group });
});
