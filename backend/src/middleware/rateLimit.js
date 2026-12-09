const rateLimit = require('express-rate-limit');

function createRateLimiters(config) {
  const isTest = config.NODE_ENV === 'test';

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: isTest ? 1000 : 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again later.' },
  });

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: isTest ? 5000 : 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.' },
  });

  const uploadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: isTest ? 1000 : 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Upload rate limit exceeded. Please try again later.' },
  });

  return { authLimiter, apiLimiter, uploadLimiter };
}

module.exports = { createRateLimiters };
