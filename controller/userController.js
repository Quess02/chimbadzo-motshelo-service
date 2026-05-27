const User = require('../model/User');
const { profileUpdateSchema } = require('../utils/validators');
const { listSessions, revokeSession } = require('../services/authStateService');

module.exports.getProfile = async (req, res) => {
  try {
    const userId = req.user.sub;
    const user = await User.findById(userId).select('email emailVerified status role profile twoFA.enabled createdAt updatedAt');
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({
      id: user._id,
      email: user.email,
      emailVerified: user.emailVerified,
      status: user.status,
      role: user.role,
      profile: user.profile || {},
      twoFAEnabled: user.twoFA?.enabled || false,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
  } catch (e) {
    res.status(500).json({ error: 'Get profile failed', details: e.message });
  }
};

module.exports.updateProfile = async (req, res) => {
    try {
        const { value, error } = profileUpdateSchema.validate(req.body);
        if (error) return res.status(400).json({
            status: false,
            message: error.message,
            error: error.message,
            errorType: "VALIDATION_ERROR"
        });

        const userId = req.user.sub;
        const update = {};

        // Only update allowed profile fields
        if (value.firstName !== undefined) update['profile.firstName'] = value.firstName;
        if (value.lastName !== undefined) update['profile.lastName'] = value.lastName;
        if (value.phoneNumber !== undefined) update['profile.phoneNumber'] = value.phoneNumber;
        if (value.dialCode !== undefined) update['profile.dialCode'] = value.dialCode;
        if (value.country !== undefined) update['profile.country'] = value.country;
        if (value.address !== undefined) update['profile.address'] = value.address;
        if (value.city !== undefined) update['profile.city'] = value.city;
        if (value.postalCode !== undefined) update['profile.postalCode'] = value.postalCode;

        const user = await User.findByIdAndUpdate(
            userId,
            { $set: update },
            { new: true }
        ).select('profile email');

        res.json({
            status: true,
            message: 'Profile updated successfully',
            userId: user._id,
            profile: {...user.profile,email:user.email} || {},
        });
    } catch (e) {
        res.status(500).json({
            status: false,
            message: 'Update profile failed',
            error: e.message,
            errorType: "INTERNAL_SERVER_ERROR"
        });
    }
};

module.exports.getSecurity = async (req, res) => {
  try {
    const userId = req.user.sub;
    const user = await User.findById(userId).select('twoFA.enabled email');
    if (!user) return res.status(404).json({ error: 'User not found' });
    const sessions = await listSessions(userId);
    res.json({ twoFAEnabled: user.twoFA?.enabled || false, sessions });
  } catch (e) {
    res.status(500).json({ error: 'Get security failed', details: e.message });
  }
};

module.exports.deleteDevice = async (req, res) => {
  try {
    const userId = req.user.sub;
    const jti = req.params.id;
    const ok = await revokeSession(userId, jti);
    if (!ok) return res.status(404).json({ error: 'Device session not found' });
    res.status(204).send();
  } catch (e) {
    res.status(500).json({ error: 'Delete device failed', details: e.message });
  }
};
