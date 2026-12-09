const express = require('express');
const { z } = require('zod');
const { registerUser, authenticateUser } = require('../services/authService');
const { requireAuth } = require('../middleware/auth');
const { ensureCsrfToken } = require('../middleware/csrf');
const { validateBody } = require('../middleware/validate');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(120),
  email: z.string().trim().email('Please provide a valid email address.').max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(128),
});

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

function createAuthRouter({ authLimiter, config }) {
  const router = express.Router();

  // Issues or returns the session-bound CSRF token before mutating requests
  router.get('/csrf-token', async (req, res, next) => {
    try {
      const csrfToken = ensureCsrfToken(req);
      await saveSession(req);
      return res.json({ csrfToken });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/register', authLimiter, validateBody(registerSchema), async (req, res, next) => {
    try {
      const user = await registerUser(req.validatedBody);

      // Regenerate session on authentication to prevent session fixation
      await regenerateSession(req);
      req.session.userId = user.id;
      const csrfToken = ensureCsrfToken(req);
      await saveSession(req);

      return res.status(201).json({ user, csrfToken });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/login', authLimiter, validateBody(loginSchema), async (req, res, next) => {
    try {
      const user = await authenticateUser({
        email: req.validatedBody.email,
        password: req.validatedBody.password,
        ip: req.ip,
        userAgent: req.get('user-agent'),
      });

      // Regenerate session to mitigate session fixation attacks
      await regenerateSession(req);
      req.session.userId = user.id;
      const csrfToken = ensureCsrfToken(req);
      await saveSession(req);

      return res.json({ user, csrfToken });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/logout', requireAuth, (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie('trustvault.sid', {
        httpOnly: true,
        secure: config.NODE_ENV === 'production',
        sameSite: config.CROSS_SITE_COOKIES ? 'none' : 'lax',
        path: '/',
      });
      return res.json({ message: 'Logged out successfully.' });
    });
  });

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const csrfToken = ensureCsrfToken(req);
      return res.json({ user: req.user, csrfToken });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = { createAuthRouter };
