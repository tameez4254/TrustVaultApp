const { loadConfig } = require('./config/env');
const { initDatabase, closeDatabase } = require('./config/db');
const { initStorage } = require('./config/storage');
const { runMigrations } = require('./utils/migrate');
const { createApp } = require('./app');

async function startServer() {
  const config = loadConfig();
  const pool = await initDatabase(config);
  await runMigrations(pool);
  initStorage(config);

  const app = createApp(config);
  const server = app.listen(config.PORT, () => {
    console.log(`TrustVault API listening on port ${config.PORT} (${config.NODE_ENV})`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start TrustVault backend:', err);
  process.exit(1);
});
