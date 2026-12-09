const crypto = require('crypto');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function ensureCsrfToken(req) {
  if (!req.session) {
    throw new Error('Session middleware must be initialized before CSRF middleware.');
  }
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  return req.session.csrfToken;
}

/**
 * Synchronizer-token CSRF protection bound to the server-side express-session.
 * Required on all state-changing HTTP methods (POST, PUT, PATCH, DELETE),
 * which is especially important when SameSite=None is used for cross-site hosting.
 */
function verifyCsrfToken(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const sessionToken = req.session && req.session.csrfToken;
  const headerToken = req.get('X-CSRF-Token');

  if (!sessionToken || !headerToken || typeof headerToken !== 'string') {
    return res.status(403).json({ error: 'Invalid or missing CSRF token.' });
  }

  const a = Buffer.from(sessionToken, 'utf8');
  const b = Buffer.from(headerToken, 'utf8');

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ error: 'Invalid or missing CSRF token.' });
  }

  return next();
}

module.exports = {
  ensureCsrfToken,
  verifyCsrfToken,
};
