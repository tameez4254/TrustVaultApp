const { getPool, withTransaction } = require('../config/db');
const { recordAuditEvent, AUDIT_ACTIONS } = require('./auditService');

async function shareDocument({ document, ownerId, recipientEmail, permission }) {
  const pool = getPool();
  const normalizedEmail = recipientEmail.trim().toLowerCase();

  const recipientRes = await pool.query(
    'SELECT id, name, email FROM users WHERE LOWER(email) = $1',
    [normalizedEmail]
  );

  if (recipientRes.rows.length === 0) {
    const err = new Error('Recipient user not found. Ask them to register first.');
    err.statusCode = 404;
    throw err;
  }

  const recipient = recipientRes.rows[0];
  if (recipient.id === ownerId) {
    const err = new Error('You cannot share a document with yourself.');
    err.statusCode = 400;
    throw err;
  }

  return withTransaction(async (client) => {
    const activeExisting = await client.query(
      `SELECT id FROM document_shares
       WHERE document_id = $1 AND shared_with_user_id = $2 AND revoked_at IS NULL`,
      [document.id, recipient.id]
    );

    if (activeExisting.rows.length > 0) {
      const err = new Error('Document is already actively shared with this user.');
      err.statusCode = 409;
      throw err;
    }

    // Always insert a fresh share row; previously revoked shares stay revoked for auditability
    const insertRes = await client.query(
      `INSERT INTO document_shares (document_id, owner_id, shared_with_user_id, permission)
       VALUES ($1, $2, $3, $4)
       RETURNING id, document_id, owner_id, shared_with_user_id, permission, created_at, revoked_at`,
      [document.id, ownerId, recipient.id, permission]
    );

    const share = insertRes.rows[0];

    await recordAuditEvent(client, {
      actorId: ownerId,
      action: AUDIT_ACTIONS.DOCUMENT_SHARE,
      documentId: document.id,
      metadata: {
        share_id: share.id,
        recipient_id: recipient.id,
        recipient_email: recipient.email,
        permission,
      },
    });

    return {
      ...share,
      recipient_name: recipient.name,
      recipient_email: recipient.email,
    };
  });
}

async function listDocumentShares(documentId) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT
       s.id,
       s.document_id,
       s.owner_id,
       s.shared_with_user_id,
       u.name AS recipient_name,
       u.email AS recipient_email,
       s.permission,
       s.created_at,
       s.revoked_at
     FROM document_shares s
     JOIN users u ON u.id = s.shared_with_user_id
     WHERE s.document_id = $1
     ORDER BY (s.revoked_at IS NOT NULL) ASC, s.created_at DESC`,
    [documentId]
  );
  return res.rows;
}

async function updateSharePermission({ document, shareId, ownerId, permission }) {
  return withTransaction(async (client) => {
    const existingRes = await client.query(
      `SELECT s.id, s.permission, s.shared_with_user_id, u.email AS recipient_email, u.name AS recipient_name
       FROM document_shares s
       JOIN users u ON u.id = s.shared_with_user_id
       WHERE s.id = $1 AND s.document_id = $2 AND s.revoked_at IS NULL`,
      [shareId, document.id]
    );

    if (existingRes.rows.length === 0) {
      const err = new Error('Active share record not found.');
      err.statusCode = 404;
      throw err;
    }

    const current = existingRes.rows[0];
    if (current.permission === permission) {
      return {
        id: current.id,
        document_id: document.id,
        permission: current.permission,
        shared_with_user_id: current.shared_with_user_id,
        recipient_email: current.recipient_email,
        recipient_name: current.recipient_name,
      };
    }

    const updateRes = await client.query(
      `UPDATE document_shares
       SET permission = $1
       WHERE id = $2 AND document_id = $3 AND revoked_at IS NULL
       RETURNING id, document_id, owner_id, shared_with_user_id, permission, created_at, revoked_at`,
      [permission, shareId, document.id]
    );

    await recordAuditEvent(client, {
      actorId: ownerId,
      action: AUDIT_ACTIONS.SHARE_PERMISSION_CHANGE,
      documentId: document.id,
      metadata: {
        share_id: shareId,
        recipient_id: current.shared_with_user_id,
        recipient_email: current.recipient_email,
        previous_permission: current.permission,
        new_permission: permission,
      },
    });

    return {
      ...updateRes.rows[0],
      recipient_name: current.recipient_name,
      recipient_email: current.recipient_email,
    };
  });
}

async function revokeShare({ document, shareId, ownerId }) {
  return withTransaction(async (client) => {
    const revokeRes = await client.query(
      `UPDATE document_shares
       SET revoked_at = NOW()
       WHERE id = $1 AND document_id = $2 AND revoked_at IS NULL
       RETURNING id, document_id, shared_with_user_id, permission, created_at, revoked_at`,
      [shareId, document.id]
    );

    if (revokeRes.rows.length === 0) {
      const err = new Error('Active share record not found or already revoked.');
      err.statusCode = 404;
      throw err;
    }

    const revoked = revokeRes.rows[0];

    await recordAuditEvent(client, {
      actorId: ownerId,
      action: AUDIT_ACTIONS.SHARE_REVOKE,
      documentId: document.id,
      metadata: {
        share_id: revoked.id,
        recipient_id: revoked.shared_with_user_id,
        previous_permission: revoked.permission,
      },
    });

    return revoked;
  });
}

module.exports = {
  shareDocument,
  listDocumentShares,
  updateSharePermission,
  revokeShare,
};
