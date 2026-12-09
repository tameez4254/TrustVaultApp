const { getPool, withTransaction } = require('../config/db');
const { getStorage } = require('../config/storage');
const {
  validateUploadedFile,
  buildStoragePath,
  buildContentDisposition,
} = require('../utils/fileValidation');
const { recordAuditEvent, AUDIT_ACTIONS } = require('./auditService');

function formatSafeDocument(doc, extra = {}) {
  // Never expose internal storage_path to API responses
  return {
    id: doc.id,
    owner_id: doc.owner_id,
    original_filename: doc.original_filename,
    mime_type: doc.mime_type,
    file_size: Number(doc.file_size),
    sha256_checksum: doc.sha256_checksum,
    created_at: doc.created_at,
    ...extra,
  };
}

async function uploadDocument({ ownerId, file }) {
  const validated = validateUploadedFile(file);
  const storagePath = buildStoragePath(ownerId, validated.ext);
  const storage = getStorage();

  await storage.upload(storagePath, file.buffer, validated.canonicalMime);

  try {
    const createdDoc = await withTransaction(async (client) => {
      const insertRes = await client.query(
        `INSERT INTO documents (owner_id, original_filename, storage_path, mime_type, file_size, sha256_checksum)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, owner_id, original_filename, mime_type, file_size, sha256_checksum, created_at`,
        [
          ownerId,
          validated.safeFilename,
          storagePath,
          validated.canonicalMime,
          validated.fileSize,
          validated.sha256Checksum,
        ]
      );

      const doc = insertRes.rows[0];

      await recordAuditEvent(client, {
        actorId: ownerId,
        action: AUDIT_ACTIONS.DOCUMENT_UPLOAD,
        documentId: doc.id,
        metadata: {
          filename: doc.original_filename,
          mime_type: doc.mime_type,
          file_size: Number(doc.file_size),
          sha256_checksum: doc.sha256_checksum,
        },
      });

      return doc;
    });

    return formatSafeDocument(createdDoc, { permission: 'owner', active_share_count: 0 });
  } catch (err) {
    // Avoid orphaned storage blobs if database insert or audit log fails
    await storage.remove(storagePath).catch(() => {});
    throw err;
  }
}

async function listOwnedDocuments(ownerId) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT
       d.id,
       d.owner_id,
       d.original_filename,
       d.mime_type,
       d.file_size,
       d.sha256_checksum,
       d.created_at,
       COUNT(s.id) FILTER (WHERE s.revoked_at IS NULL)::int AS active_share_count
     FROM documents d
     LEFT JOIN document_shares s ON s.document_id = d.id
     WHERE d.owner_id = $1 AND d.deleted_at IS NULL
     GROUP BY d.id
     ORDER BY d.created_at DESC`,
    [ownerId]
  );

  return res.rows.map((row) =>
    formatSafeDocument(row, {
      permission: 'owner',
      active_share_count: row.active_share_count,
    })
  );
}

async function listSharedWithUser(userId) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT
       d.id,
       d.owner_id,
       u.name AS owner_name,
       u.email AS owner_email,
       d.original_filename,
       d.mime_type,
       d.file_size,
       d.sha256_checksum,
       d.created_at,
       s.id AS share_id,
       s.permission,
       s.created_at AS shared_at
     FROM document_shares s
     JOIN documents d ON d.id = s.document_id
     JOIN users u ON u.id = d.owner_id
     WHERE s.shared_with_user_id = $1
       AND s.revoked_at IS NULL
       AND d.deleted_at IS NULL
     ORDER BY s.created_at DESC`,
    [userId]
  );

  return res.rows.map((row) =>
    formatSafeDocument(row, {
      owner_name: row.owner_name,
      owner_email: row.owner_email,
      share_id: row.share_id,
      permission: row.permission,
      shared_at: row.shared_at,
    })
  );
}

async function getDocumentMetadataWithOwner(doc, permission) {
  const pool = getPool();
  const ownerRes = await pool.query('SELECT name, email FROM users WHERE id = $1', [doc.owner_id]);
  const owner = ownerRes.rows[0] || { name: 'Unknown', email: '' };

  return formatSafeDocument(doc, {
    owner_name: owner.name,
    owner_email: owner.email,
    permission,
  });
}

async function fetchDocumentForDelivery({ doc, actorId, mode }) {
  const storage = getStorage();
  const buffer = await storage.download(doc.storage_path);

  const action =
    mode === 'download' ? AUDIT_ACTIONS.DOCUMENT_DOWNLOAD : AUDIT_ACTIONS.DOCUMENT_VIEW;

  await withTransaction(async (client) => {
    await recordAuditEvent(client, {
      actorId,
      action,
      documentId: doc.id,
      metadata: {
        filename: doc.original_filename,
        mode,
      },
    });
  });

  const dispositionType = mode === 'download' ? 'attachment' : 'inline';
  return {
    buffer,
    mimeType: doc.mime_type,
    contentDisposition: buildContentDisposition(dispositionType, doc.original_filename),
  };
}

async function softDeleteDocument({ doc, actorId }) {
  const storage = getStorage();

  await withTransaction(async (client) => {
    const delRes = await client.query(
      `UPDATE documents
       SET deleted_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING id`,
      [doc.id]
    );

    if (delRes.rows.length === 0) {
      const err = new Error('Document not found.');
      err.statusCode = 404;
      throw err;
    }

    // Revoke any active shares when document is deleted
    await client.query(
      `UPDATE document_shares
       SET revoked_at = NOW()
       WHERE document_id = $1 AND revoked_at IS NULL`,
      [doc.id]
    );

    await recordAuditEvent(client, {
      actorId,
      action: AUDIT_ACTIONS.DOCUMENT_DELETE,
      documentId: doc.id,
      metadata: {
        filename: doc.original_filename,
      },
    });
  });

  // Remove the private object from storage while preserving the soft-deleted DB row for audit integrity
  await storage.remove(doc.storage_path).catch(() => {});
}

module.exports = {
  uploadDocument,
  listOwnedDocuments,
  listSharedWithUser,
  getDocumentMetadataWithOwner,
  fetchDocumentForDelivery,
  softDeleteDocument,
};
