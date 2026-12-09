const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const { getPool } = require('../config/db');
const { getAllAuditLogsAdmin, verifyAuditChain } = require('../services/auditService');

function createAdminRouter() {
  const router = express.Router();

  // All admin routes require authenticated admin role
  router.use(requireAuth, requireRole('admin'));

  router.get('/overview', async (_req, res, next) => {
    try {
      const pool = getPool();
      const [usersCount, docsCount, activeSharesCount, auditCount, verification] =
        await Promise.all([
          pool.query('SELECT COUNT(*)::int AS count FROM users'),
          pool.query('SELECT COUNT(*)::int AS count FROM documents WHERE deleted_at IS NULL'),
          pool.query(
            `SELECT COUNT(*)::int AS count FROM document_shares s
             JOIN documents d ON d.id = s.document_id
             WHERE s.revoked_at IS NULL AND d.deleted_at IS NULL`
          ),
          pool.query('SELECT COUNT(*)::int AS count FROM audit_logs'),
          verifyAuditChain(),
        ]);

      return res.json({
        overview: {
          totalUsers: usersCount.rows[0].count,
          totalActiveDocuments: docsCount.rows[0].count,
          totalActiveShares: activeSharesCount.rows[0].count,
          totalAuditEntries: auditCount.rows[0].count,
          chainVerification: verification,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/audit', async (_req, res, next) => {
    try {
      const logs = await getAllAuditLogsAdmin(300);
      return res.json({ logs });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/users', async (_req, res, next) => {
    try {
      const pool = getPool();
      const resUsers = await pool.query(
        'SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC'
      );
      return res.json({ users: resUsers.rows });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = { createAdminRouter };
