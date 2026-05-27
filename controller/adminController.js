const User = require('../model/User');
const { getFailed, unlockAccount, resetFailed, setOtp } = require('../services/authStateService');
const { generateOTP, sendEmailOtp } = require('../services/emailService');

module.exports.listUsers = async (req, res) => {
  try {
    const { status, role, email, page = 1, limit = 20 } = req.query;
    const q = {};
    if (status) q.status = status;
    if (role) q.role = role;
    if (email) q.email = { $regex: new RegExp(email, 'i') };
    const skip = (Number(page) - 1) * Number(limit);
    const [items, total] = await Promise.all([
      User.find(q).select('email emailVerified status role createdAt').skip(skip).limit(Number(limit)).sort({ createdAt: -1 }),
      User.countDocuments(q),
    ]);
    res.json({ items, total, page: Number(page), limit: Number(limit) });
  } catch (e) {
    res.status(500).json({ error: 'List users failed', details: e.message });
  }
};

module.exports.deactivateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    user.status = 'deactivated';
    await user.save();
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Deactivate user failed', details: e.message });
  }
};

module.exports.reactivateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    user.status = 'active';
    await user.save();
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Reactivate user failed', details: e.message });
  }
};

module.exports.unlockUser = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    await unlockAccount(user.email);
    await resetFailed(user.email);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Unlock user failed', details: e.message });
  }
};

module.exports.failedAttempts = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id).select('email');
    if (!user) return res.status(404).json({ error: 'User not found' });
    const attempts = await getFailed(user.email);
    res.json({ attempts });
  } catch (e) {
    res.status(500).json({ error: 'Get failed attempts failed', details: e.message });
  }
};

module.exports.forceReset = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id).select('email');
    if (!user) return res.status(404).json({ error: 'User not found' });
    const otp = generateOTP();
    await setOtp(user.email, 'reset', otp);
    await sendEmailOtp(user.email, 'Admin initiated password reset OTP', otp);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Force reset failed', details: e.message });
  }
};
