const User = require('../model/User');

module.exports = async function admin(req, res, next) {
  try {
    const userId = req.user && req.user.sub;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const user = await User.findById(userId).select('role');
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    if (user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    next();
  } catch (e) {
    res.status(500).json({ error: 'Admin check failed', details: e.message });
  }
}
