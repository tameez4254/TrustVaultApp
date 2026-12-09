const { getPool } = require('../config/db');

/**
 * Centralized server-side document authorization middleware.
 * Every request re-queries PostgreSQL for the latest document and share state.
 * Zero authorization decisions are cached or read from client-supplied fields.
 *
 * @param {'metadata'|'view'|'download'|'owner_only'} requiredAction
 */
function authorizeDocument(requiredAction) {
  return async (req, res, next) => {
    try {
      const userId = req.user && req.user.id;
      if (!userId) {
        return res.status(401).json({ error: 'Authentication required.' });
      }

      const documentId = req.params.id;
      const pool = getPool();

      const docRes = await pool.query(
        `SELECT id, owner_id, original_filename, storage_path, mime_type, file_size, sha256_checksum, created_at, deleted_at
         FROM documents
         WHERE id = $1`,
        [documentId]
      );

      if (docRes.rows.length === 0 || docRes.rows[0].deleted_at !== null) {
        return res.status(404).json({ error: 'Document not found.' });
      }

      const doc = docRes.rows[0];

      // 1. Document owner has full access to their own document
      if (doc.owner_id === userId) {
        req.document = doc;
        req.documentPermission = 'owner';
        return next();
      }

      // 2. Check active share record in PostgreSQL (revoked_at MUST be NULL)
      const activeShareRes = await pool.query(
        `SELECT id, permission, created_at
         FROM document_shares
         WHERE document_id = $1
           AND shared_with_user_id = $2
           AND revoked_at IS NULL
         LIMIT 1`,
        [documentId, userId]
      );

      if (activeShareRes.rows.length === 0) {
        // Distinguish revoked former recipient (403) from never-authorized user (404)
        // so unrelated attackers cannot enumerate whether a private document ID exists.
        const revokedCheck = await pool.query(
          `SELECT 1 FROM document_shares
           WHERE document_id = $1 AND shared_with_user_id = $2
           LIMIT 1`,
          [documentId, userId]
        );
        if (revokedCheck.rows.length > 0) {
          return res.status(403).json({ error: 'Access denied: sharing permission has been revoked.' });
        }
        return res.status(404).json({ error: 'Document not found.' });
      }

      const share = activeShareRes.rows[0];

      // 3. Enforce action-level permission boundaries (G3 & G4)
      if (requiredAction === 'owner_only') {
        return res.status(403).json({ error: 'Forbidden: only the document owner can perform this action.' });
      }

      if (requiredAction === 'download' && share.permission !== 'download') {
        return res.status(403).json({ error: 'Forbidden: download permission is required.' });
      }

      // 'metadata' and 'view' are allowed for both 'view' and 'download' shares
      req.document = doc;
      req.documentShare = share;
      req.documentPermission = share.permission;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = { authorizeDocument };
