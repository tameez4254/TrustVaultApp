const express = require('express');
const multer = require('multer');
const { requireAuth } = require('../middleware/auth');
const { authorizeDocument } = require('../middleware/authorize');
const { validateUuidParams } = require('../middleware/validate');
const { MAX_FILE_SIZE_BYTES } = require('../utils/fileValidation');
const {
  uploadDocument,
  listOwnedDocuments,
  listSharedWithUser,
  getDocumentMetadataWithOwner,
  fetchDocumentForDelivery,
  softDeleteDocument,
} = require('../services/documentService');
const { getPool } = require('../config/db');
const { getUserAccessibleAuditLogs } = require('../services/auditService');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
});

function createDocumentRouter({ uploadLimiter }) {
  const router = express.Router();

  // Dashboard aggregate stats for the authenticated user
  router.get('/dashboard', requireAuth, async (req, res, next) => {
    try {
      const pool = getPool();
      const userId = req.user.id;

      const [ownedCountRes, sharedByMeRes, sharedWithMeRes, recentActivity] = await Promise.all([
        pool.query(
          'SELECT COUNT(*)::int AS count FROM documents WHERE owner_id = $1 AND deleted_at IS NULL',
          [userId]
        ),
        pool.query(
          `SELECT COUNT(DISTINCT s.document_id)::int AS count
           FROM document_shares s
           JOIN documents d ON d.id = s.document_id
           WHERE s.owner_id = $1 AND s.revoked_at IS NULL AND d.deleted_at IS NULL`,
          [userId]
        ),
        pool.query(
          `SELECT COUNT(*)::int AS count
           FROM document_shares s
           JOIN documents d ON d.id = s.document_id
           WHERE s.shared_with_user_id = $1 AND s.revoked_at IS NULL AND d.deleted_at IS NULL`,
          [userId]
        ),
        getUserAccessibleAuditLogs(userId, 10),
      ]);

      return res.json({
        stats: {
          ownedCount: ownedCountRes.rows[0].count,
          sharedByMeCount: sharedByMeRes.rows[0].count,
          sharedWithMeCount: sharedWithMeRes.rows[0].count,
        },
        recentActivity,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', requireAuth, uploadLimiter, upload.single('file'), async (req, res, next) => {
    try {
      // ownerId is ALWAYS taken from the authenticated server-side session
      const doc = await uploadDocument({
        ownerId: req.user.id,
        file: req.file,
      });
      return res.status(201).json({ document: doc });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/owned', requireAuth, async (req, res, next) => {
    try {
      const documents = await listOwnedDocuments(req.user.id);
      return res.json({ documents });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/shared', requireAuth, async (req, res, next) => {
    try {
      const documents = await listSharedWithUser(req.user.id);
      return res.json({ documents });
    } catch (err) {
      return next(err);
    }
  });

  router.get(
    '/:id',
    requireAuth,
    validateUuidParams('id'),
    authorizeDocument('metadata'),
    async (req, res, next) => {
      try {
        const document = await getDocumentMetadataWithOwner(
          req.document,
          req.documentPermission
        );
        return res.json({ document });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get(
    '/:id/view',
    requireAuth,
    validateUuidParams('id'),
    authorizeDocument('view'),
    async (req, res, next) => {
      try {
        const delivery = await fetchDocumentForDelivery({
          doc: req.document,
          actorId: req.user.id,
          mode: 'view',
        });

        res.set({
          'Content-Type': delivery.mimeType,
          'Content-Disposition': delivery.contentDisposition,
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          Pragma: 'no-cache',
          'X-Content-Type-Options': 'nosniff',
        });

        return res.send(delivery.buffer);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get(
    '/:id/download',
    requireAuth,
    validateUuidParams('id'),
    authorizeDocument('download'),
    async (req, res, next) => {
      try {
        const delivery = await fetchDocumentForDelivery({
          doc: req.document,
          actorId: req.user.id,
          mode: 'download',
        });

        res.set({
          'Content-Type': delivery.mimeType,
          'Content-Disposition': delivery.contentDisposition,
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          Pragma: 'no-cache',
          'X-Content-Type-Options': 'nosniff',
        });

        return res.send(delivery.buffer);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.delete(
    '/:id',
    requireAuth,
    validateUuidParams('id'),
    authorizeDocument('owner_only'),
    async (req, res, next) => {
      try {
        await softDeleteDocument({ doc: req.document, actorId: req.user.id });
        return res.json({ message: 'Document deleted successfully.' });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}

module.exports = { createDocumentRouter };
