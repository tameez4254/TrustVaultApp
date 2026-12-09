const bcrypt = require('bcrypt');
const { getPool, withTransaction } = require('../config/db');
const { recordAuditEvent, AUDIT_ACTIONS } = require('./auditService');

const BCRYPT_ROUNDS = 12;
// Pre-computed bcrypt hash used solely for constant-time rejection when email is unknown
const DUMMY_PASSWORD_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO9z0q5u7kO5l3W7S3h6F5x1f2q7e8w9u';

async function registerUser({ name, email, password }) {
  const pool = getPool();
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedName = name.trim();

  const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [
    normalizedEmail,
  ]);
  if (existing.rows.length > 0) {
    const err = new Error('An account with this email already exists.');
    err.statusCode = 409;
    throw err;
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  try {
    // Role is ALWAYS forced to 'user' on self-registration; never read from request body
    const res = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'user')
       RETURNING id, name, email, role, created_at`,
      [trimmedName, normalizedEmail, passwordHash]
    );
    return res.rows[0];
  } catch (err) {
    if (err.code === '23505') {
      const conflictErr = new Error('An account with this email already exists.');
      conflictErr.statusCode = 409;
      throw conflictErr;
    }
    throw err;
  }
}

async function authenticateUser({ email, password, ip, userAgent }) {
  const pool = getPool();
  const normalizedEmail = email.trim().toLowerCase();

  const res = await pool.query(
    'SELECT id, name, email, password_hash, role, created_at FROM users WHERE LOWER(email) = $1',
    [normalizedEmail]
  );

  const user = res.rows[0];
  if (!user) {
    // Perform dummy hash comparison to reduce user-enumeration timing leakage
    await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
    const err = new Error('Invalid email or password.');
    err.statusCode = 401;
    throw err;
  }

  const passwordValid = await bcrypt.compare(password, user.password_hash);
  if (!passwordValid) {
    const err = new Error('Invalid email or password.');
    err.statusCode = 401;
    throw err;
  }

  // Record exactly one LOGIN_SUCCESS audit event transactionally
  await withTransaction(async (client) => {
    await recordAuditEvent(client, {
      actorId: user.id,
      action: AUDIT_ACTIONS.LOGIN_SUCCESS,
      documentId: null,
      metadata: {
        ip: ip || 'unknown',
        userAgent: (userAgent || '').slice(0, 200),
      },
    });
  });

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    created_at: user.created_at,
  };
}

module.exports = {
  registerUser,
  authenticateUser,
};
