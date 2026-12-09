const fs = require('fs');
const path = require('path');
const { loadConfig } = require('../config/env');
const { initDatabase, getPool, closeDatabase } = require('../config/db');

async function runMigrations(poolArg) {
  const pool = poolArg || getPool();
  const migrationsDir = path.resolve(__dirname, '../../migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  // Ensure schema_migrations exists before querying it
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const appliedRes = await pool.query('SELECT version FROM schema_migrations');
  const applied = new Set(appliedRes.rows.map((r) => r.version));

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (typeof client.exec === 'function') {
        // PGlite supports multi-statement SQL via exec()
        await client.exec(sql);
      } else {
        await client.query(sql);
      }
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
      await client.query('COMMIT');
      if (process.env.NODE_ENV !== 'test') {
        console.log(`Applied migration: ${file}`);
      }
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${err.message}`);
    } finally {
      client.release();
    }
  }
}

// Allow running directly via `npm run migrate`
if (require.main === module) {
  (async () => {
    try {
      const config = loadConfig();
      const pool = await initDatabase(config);
      await runMigrations(pool);
      console.log('All migrations applied successfully.');
      await closeDatabase();
      process.exit(0);
    } catch (err) {
      console.error('Migration runner failed:', err);
      process.exit(1);
    }
  })();
}

module.exports = { runMigrations };
