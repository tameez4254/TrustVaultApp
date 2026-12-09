const { getPool } = require('../config/db');

/**
 * Verifies that the request carries a valid server-side session and resolves
 * the user's current identity and role directly from PostgreSQL.
 */
async function requireAuth(req, res, next) {
  try {
    if (!req.session || !req.session.userId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const pool = getPool();
    const result = await pool.query(
      'SELECT id, name, email, role, created_at FROM users WHERE id = $1',
      [req.session.userId]
    );

    if (result.rows.length === 0) {
      req.session.destroy(() => {});
      return res.status(401).json({ error: 'Authentication required.' });
    }

    req.user = result.rows[0];
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient privileges for this operation.' });
    }
    return next();
  };
}

module.exports = {
  requireAuth,
  requireRole,
};
