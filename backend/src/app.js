const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);

const { getPool } = require('./config/db');
const { createRateLimiters } = require('./middleware/rateLimit');
const { verifyCsrfToken } = require('./middleware/csrf');
const { errorHandler } = require('./middleware/errorHandler');
const { createAuthRouter } = require('./routes/authRoutes');
const { createDocumentRouter } = require('./routes/documentRoutes');
const { createShareRouter } = require('./routes/shareRoutes');
const { createAuditRouter } = require('./routes/auditRoutes');
const { createAdminRouter } = require('./routes/adminRoutes');

function createApp(config) {
  const app = express();

  if (config.TRUST_PROXY > 0) {
    app.set('trust proxy', config.TRUST_PROXY);
  }

  // 1. Security HTTP headers
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  // 2. Strict CORS allowlist with credentials support
  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server, curl, or same-origin requests with no Origin header
        if (!origin) return callback(null, true);
        if (config.ALLOWED_ORIGINS.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    })
  );

  app.use(express.json({ limit: '1mb' }));

  // 3. PostgreSQL-backed HTTP-only session middleware
  const pool = getPool();
  app.use(
    session({
      name: 'trustvault.sid',
      store: new PgSession({
        pool,
        tableName: 'session',
        createTableIfMissing: false,
      }),
      secret: config.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        secure: config.NODE_ENV === 'production',
        sameSite: config.CROSS_SITE_COOKIES ? 'none' : 'lax',
        maxAge: config.SESSION_MAX_AGE_MS,
        path: '/',
      },
    })
  );

  // 4. Rate limiters
  const { authLimiter, apiLimiter, uploadLimiter } = createRateLimiters(config);
  app.use('/api', apiLimiter);

  // 5. Health check (verifies PostgreSQL connectivity)
  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      return res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
    } catch (_err) {
      return res.status(503).json({ status: 'error', database: 'disconnected' });
    }
  });

  // 6. Synchronizer-token CSRF verification for all mutating API requests
  app.use('/api', verifyCsrfToken);

  // 7. REST API routers
  app.use('/api/auth', createAuthRouter({ authLimiter, config }));
  app.use('/api/documents', createDocumentRouter({ uploadLimiter }));
  app.use('/api/documents', createShareRouter());
  app.use('/api', createAuditRouter());
  app.use('/api/admin', createAdminRouter());

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // 8. Safe error handler
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
