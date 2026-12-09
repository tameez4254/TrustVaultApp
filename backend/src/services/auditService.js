const crypto = require('crypto');
const { getPool } = require('../config/db');

const GENESIS_HASH = '0'.repeat(64);

const AUDIT_ACTIONS = Object.freeze({
  LOGIN_SUCCESS: 'LOGIN_SUCCESS',
  DOCUMENT_UPLOAD: 'DOCUMENT_UPLOAD',
  DOCUMENT_SHARE: 'DOCUMENT_SHARE',
  SHARE_PERMISSION_CHANGE: 'SHARE_PERMISSION_CHANGE',
  SHARE_REVOKE: 'SHARE_REVOKE',
  DOCUMENT_VIEW: 'DOCUMENT_VIEW',
  DOCUMENT_DOWNLOAD: 'DOCUMENT_DOWNLOAD',
  DOCUMENT_DELETE: 'DOCUMENT_DELETE',
});

/**
 * Recursively sorts object keys so PostgreSQL JSONB key-reordering never causes
 * false hash mismatches during audit-chain verification.
 */
function canonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    const pairs = keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`);
    return `{${pairs.join(',')}}`;
  }
  return JSON.stringify(value);
}

function computeEntryHash({ actorId, action, documentId, timestampIso, metadata, previousHash }) {
  const payload = [
    String(actorId),
    String(action),
    documentId ? String(documentId) : 'NULL',
    timestampIso,
    canonicalJson(metadata || {}),
    previousHash,
  ].join('|');

  return crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
}

/**
 * Appends a tamper-evident audit entry inside the caller's PostgreSQL transaction.
 * Acquires SHARE ROW EXCLUSIVE table lock so concurrent transactions cannot fork
 * or corrupt the SHA-256 hash chain.
 */
async function recordAuditEvent(client, { actorId, action, documentId = null, metadata = {} }) {
  if (!actorId) {
    throw new Error('Audit actorId is required and must come from the authenticated session.');
  }

  // Serialize hash-chain writers while still allowing concurrent SELECT queries
  await client.query('LOCK TABLE audit_logs IN SHARE ROW EXCLUSIVE MODE');

  const latestRes = await client.query(
    'SELECT entry_hash FROM audit_logs ORDER BY id DESC LIMIT 1'
  );
  const previousHash = latestRes.rows.length > 0 ? latestRes.rows[0].entry_hash : GENESIS_HASH;

  // Truncate to millisecond precision so JS Date <-> Postgres TIMESTAMPTZ round-trips cleanly
  const now = new Date();
  const timestampIso = now.toISOString();
  const safeMetadata = metadata && typeof metadata === 'object' ? metadata : {};

  const entryHash = computeEntryHash({
    actorId,
    action,
    documentId,
    timestampIso,
    metadata: safeMetadata,
    previousHash,
  });

  const insertRes = await client.query(
    `INSERT INTO audit_logs (actor_id, action, document_id, timestamp, metadata, previous_hash, entry_hash)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
     RETURNING id, actor_id, action, document_id, timestamp, metadata, previous_hash, entry_hash`,
    [
      actorId,
      action,
      documentId,
      timestampIso,
      JSON.stringify(safeMetadata),
      previousHash,
      entryHash,
    ]
  );

  return insertRes.rows[0];
}

/**
 * Verifies the entire audit_logs hash chain from genesis to the latest entry.
 */
async function verifyAuditChain(poolArg) {
  const pool = poolArg || getPool();
  const res = await pool.query(
    `SELECT id, actor_id, action, document_id, timestamp, metadata, previous_hash, entry_hash
     FROM audit_logs
     ORDER BY id ASC`
  );

  const rows = res.rows;
  let expectedPrevious = GENESIS_HASH;

  for (const row of rows) {
    if (row.previous_hash !== expectedPrevious) {
      return {
        valid: false,
        totalEntries: rows.length,
        brokenAtId: Number(row.id),
        reason: 'Previous hash linkage mismatch detected.',
        verifiedAt: new Date().toISOString(),
      };
    }

    const timestampIso = new Date(row.timestamp).toISOString();
    const recomputed = computeEntryHash({
      actorId: row.actor_id,
      action: row.action,
      documentId: row.document_id,
      timestampIso,
      metadata: row.metadata || {},
      previousHash: row.previous_hash,
    });

    if (recomputed !== row.entry_hash) {
      return {
        valid: false,
        totalEntries: rows.length,
        brokenAtId: Number(row.id),
        reason: 'Entry hash integrity mismatch detected.',
        verifiedAt: new Date().toISOString(),
      };
    }

    expectedPrevious = row.entry_hash;
  }

  return {
    valid: true,
    totalEntries: rows.length,
    brokenAtId: null,
    reason: null,
    verifiedAt: new Date().toISOString(),
  };
}

async function getDocumentAuditLogs(documentId) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT
       a.id,
       a.actor_id,
       u.name AS actor_name,
       u.email AS actor_email,
       a.action,
       a.document_id,
       d.original_filename AS document_filename,
       a.timestamp,
       a.metadata,
       a.previous_hash,
       a.entry_hash
     FROM audit_logs a
     JOIN users u ON u.id = a.actor_id
     LEFT JOIN documents d ON d.id = a.document_id
     WHERE a.document_id = $1
     ORDER BY a.id ASC`,
    [documentId]
  );
  return res.rows;
}

async function getUserAccessibleAuditLogs(userId, limit = 100) {
  const pool = getPool();
  // Users can inspect audit events ONLY for documents they own (or their own login events)
  const res = await pool.query(
    `SELECT
       a.id,
       a.actor_id,
       u.name AS actor_name,
       u.email AS actor_email,
       a.action,
       a.document_id,
       d.original_filename AS document_filename,
       a.timestamp,
       a.metadata,
       a.previous_hash,
       a.entry_hash
     FROM audit_logs a
     JOIN users u ON u.id = a.actor_id
     LEFT JOIN documents d ON d.id = a.document_id
     WHERE d.owner_id = $1
        OR (a.document_id IS NULL AND a.actor_id = $1)
     ORDER BY a.id DESC
     LIMIT $2`,
    [userId, limit]
  );
  return res.rows;
}

async function getAllAuditLogsAdmin(limit = 200) {
  const pool = getPool();
  const res = await pool.query(
    `SELECT
       a.id,
       a.actor_id,
       u.name AS actor_name,
       u.email AS actor_email,
       a.action,
       a.document_id,
       d.original_filename AS document_filename,
       a.timestamp,
       a.metadata,
       a.previous_hash,
       a.entry_hash
     FROM audit_logs a
     JOIN users u ON u.id = a.actor_id
     LEFT JOIN documents d ON d.id = a.document_id
     ORDER BY a.id DESC
     LIMIT $1`,
    [limit]
  );
  return res.rows;
}

module.exports = {
  GENESIS_HASH,
  AUDIT_ACTIONS,
  canonicalJson,
  computeEntryHash,
  recordAuditEvent,
  verifyAuditChain,
  getDocumentAuditLogs,
  getUserAccessibleAuditLogs,
  getAllAuditLogsAdmin,
};
