const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { authorizeDocument } = require('../middleware/authorize');
const { validateUuidParams } = require('../middleware/validate');
const {
  getDocumentAuditLogs,
  getUserAccessibleAuditLogs,
  verifyAuditChain,
} = require('../services/auditService');

function createAuditRouter() {
  const router = express.Router();

  // Returns audit logs scoped strictly to documents owned by the user (plus their own logins)
  router.get('/audit/my', requireAuth, async (req, res, next) => {
    try {
      const logs = await getUserAccessibleAuditLogs(req.user.id, 150);
      return res.json({ logs });
    } catch (err) {
      return next(err);
    }
  });

  // Verifies cryptographic SHA-256 hash-chain integrity across audit_logs
  router.get('/audit/verify', requireAuth, async (_req, res, next) => {
    try {
      const verification = await verifyAuditChain();
      return res.json({ verification });
    } catch (err) {
      return next(err);
    }
  });

  // Document-specific audit logs: strictly owner-only
  router.get(
    '/documents/:id/audit',
    requireAuth,
    validateUuidParams('id'),
    authorizeDocument('owner_only'),
    async (req, res, next) => {
      try {
        const logs = await getDocumentAuditLogs(req.document.id);
        return res.json({ logs });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}

module.exports = { createAuditRouter };
