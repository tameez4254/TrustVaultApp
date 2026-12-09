const { Pool } = require('pg');

let activePool = null;
let pgliteInstance = null;

/**
 * Wraps @electric-sql/pglite in a pg.Pool-compatible interface for local automated
 * integration tests when TEST_DATABASE_URL is not configured.
 * PGlite executes genuine PostgreSQL SQL, PL/pgSQL triggers, locks, and transactions.
 */
function createPglitePool(pglite) {
  // Simple async mutex to serialize pg.Pool.connect() checkout in single-process tests
  // while still honoring real PostgreSQL transaction semantics.
  let txQueue = Promise.resolve();

  const normalizeQueryArgs = (textOrConfig, valuesOrCb, maybeCb) => {
    let text = textOrConfig;
    let values = [];
    let cb = null;

    if (typeof textOrConfig === 'object' && textOrConfig !== null) {
      text = textOrConfig.text;
      values = textOrConfig.values || [];
      cb = typeof valuesOrCb === 'function' ? valuesOrCb : null;
    } else if (typeof valuesOrCb === 'function') {
      cb = valuesOrCb;
    } else {
      values = valuesOrCb || [];
      cb = typeof maybeCb === 'function' ? maybeCb : null;
    }
    return { text, values, cb };
  };

  const runQuery = async (textOrConfig, valuesOrCb, maybeCb) => {
    const { text, values, cb } = normalizeQueryArgs(textOrConfig, valuesOrCb, maybeCb);
    try {
      const result = await pglite.query(text, values);
      const pgResult = {
        rows: result.rows || [],
        rowCount: result.affectedRows ?? (result.rows ? result.rows.length : 0),
        fields: result.fields || [],
      };
      if (cb) cb(null, pgResult);
      return pgResult;
    } catch (err) {
      if (cb) {
        cb(err);
        return undefined;
      }
      throw err;
    }
  };

  return {
    query: runQuery,
    exec: (sql) => pglite.exec(sql),
    connect: async () => {
      // Queue connection checkout so concurrent transactions don't interleave on one PGlite socket
      let releaseLock;
      const next = new Promise((resolve) => {
        releaseLock = resolve;
      });
      const prev = txQueue;
      txQueue = prev.then(() => next);
      await prev;

      let released = false;
      return {
        query: runQuery,
        exec: (sql) => pglite.exec(sql),
        release: () => {
          if (!released) {
            released = true;
            releaseLock();
          }
        },
      };
    },
    end: async () => {
      await pglite.close();
    },
  };
}

async function initDatabase(config) {
  if (activePool) return activePool;

  if (config.NODE_ENV === 'test' && !config.TEST_DATABASE_URL) {
    const { PGlite } = require('@electric-sql/pglite');
    pgliteInstance = new PGlite();
    await pgliteInstance.waitReady;
    activePool = createPglitePool(pgliteInstance);
    return activePool;
  }

  const connectionString =
    config.NODE_ENV === 'test' ? config.TEST_DATABASE_URL : config.DATABASE_URL;

  if (!connectionString) {
    throw new Error('DATABASE_URL is required to connect to PostgreSQL.');
  }

  activePool = new Pool({
    connectionString,
    ssl: config.DATABASE_SSL ? { rejectUnauthorized: false } : false,
    max: 15,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  // Verify initial connectivity
  await activePool.query('SELECT 1');
  return activePool;
}

function getPool() {
  if (!activePool) {
    throw new Error('Database has not been initialized. Call initDatabase(config) first.');
  }
  return activePool;
}

/**
 * Executes a callback inside an ACID PostgreSQL transaction.
 * Automatically commits on success and rolls back on any error.
 */
async function withTransaction(fn) {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_rollbackErr) {
      // Ignore secondary rollback failure and rethrow original error
    }
    throw err;
  } finally {
    client.release();
  }
}

async function closeDatabase() {
  if (activePool) {
    await activePool.end();
    activePool = null;
    pgliteInstance = null;
  }
}

module.exports = {
  initDatabase,
  getPool,
  withTransaction,
  closeDatabase,
};
