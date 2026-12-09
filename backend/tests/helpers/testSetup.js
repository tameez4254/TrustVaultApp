const request = require('supertest');
const { loadConfig } = require('../../src/config/env');
const { initDatabase, getPool, closeDatabase } = require('../../src/config/db');
const { initStorage, resetStorageForTests } = require('../../src/config/storage');
const { runMigrations } = require('../../src/utils/migrate');
const { createApp } = require('../../src/app');

async function setupTestApp() {
  process.env.NODE_ENV = 'test';
  const config = loadConfig();
  const pool = await initDatabase(config);
  await runMigrations(pool);
  initStorage(config);
  const app = createApp(config);
  return { app, pool, config };
}

async function teardownTestApp() {
  resetStorageForTests();
  await closeDatabase();
}

/**
 * Helper wrapper around supertest.agent that transparently fetches and attaches
 * the session-bound X-CSRF-Token header for mutating requests.
 */
class AuthenticatedAgent {
  constructor(app) {
    this.agent = request.agent(app);
    this.csrfToken = null;
  }

  async fetchCsrf() {
    const res = await this.agent.get('/api/auth/csrf-token');
    this.csrfToken = res.body.csrfToken;
    return this.csrfToken;
  }

  async register({ name, email, password, extraBody = {} }) {
    if (!this.csrfToken) await this.fetchCsrf();
    const res = await this.agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', this.csrfToken)
      .send({ name, email, password, ...extraBody });
    if (res.body && res.body.csrfToken) {
      this.csrfToken = res.body.csrfToken;
    }
    return res;
  }

  async login({ email, password }) {
    if (!this.csrfToken) await this.fetchCsrf();
    const res = await this.agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', this.csrfToken)
      .send({ email, password });
    if (res.body && res.body.csrfToken) {
      this.csrfToken = res.body.csrfToken;
    }
    return res;
  }

  async logout() {
    const res = await this.agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', this.csrfToken || '');
    this.csrfToken = null;
    return res;
  }

  get(url) {
    return this.agent.get(url);
  }

  post(url) {
    return this.agent.post(url).set('X-CSRF-Token', this.csrfToken || '');
  }

  patch(url) {
    return this.agent.patch(url).set('X-CSRF-Token', this.csrfToken || '');
  }

  delete(url) {
    return this.agent.delete(url).set('X-CSRF-Token', this.csrfToken || '');
  }
}

module.exports = {
  setupTestApp,
  teardownTestApp,
  AuthenticatedAgent,
  getPool,
};
