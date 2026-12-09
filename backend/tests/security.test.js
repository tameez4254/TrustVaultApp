import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const request = require('supertest');
const bcrypt = require('bcrypt');
const { setupTestApp, teardownTestApp, AuthenticatedAgent } = require('./helpers/testSetup');
const { verifyAuditChain } = require('../src/services/auditService');
const { validateUploadedFile } = require('../src/utils/fileValidation');

let app;
let pool;

let userA; // Document owner
let userB; // Authorized recipient
let userC; // Unauthorized attacker
let adminAgent; // Administrator

let userAInfo;
let userBInfo;
let userCInfo;
let adminInfo;

const SAMPLE_PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF\n');
const SAMPLE_TXT_BYTES = Buffer.from('Confidential TrustVault Financial Report Q4 2026\n');

describe('TrustVault Security Integration Suite (G1 - G5)', () => {
  beforeAll(async () => {
    const setup = await setupTestApp();
    app = setup.app;
    pool = setup.pool;

    userA = new AuthenticatedAgent(app);
    userB = new AuthenticatedAgent(app);
    userC = new AuthenticatedAgent(app);
    adminAgent = new AuthenticatedAgent(app);

    const regA = await userA.register({
      name: 'Alice Owner',
      email: 'alice@trustvault.test',
      password: 'PasswordA123!',
      extraBody: { role: 'admin' }, // Attempted privilege escalation on registration
    });
    expect(regA.status).toBe(201);
    expect(regA.body.user.role).toBe('user'); // Must ignore supplied role
    userAInfo = regA.body.user;

    const regB = await userB.register({
      name: 'Bob Recipient',
      email: 'bob@trustvault.test',
      password: 'PasswordB123!',
    });
    expect(regB.status).toBe(201);
    userBInfo = regB.body.user;

    const regC = await userC.register({
      name: 'Charlie Attacker',
      email: 'charlie@trustvault.test',
      password: 'PasswordC123!',
    });
    expect(regC.status).toBe(201);
    userCInfo = regC.body.user;

    // Seed an admin account directly in PostgreSQL (never self-assigned via API)
    const adminHash = await bcrypt.hash('AdminPass123!', 10);
    const adminInsert = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, 'admin')
       RETURNING id, name, email, role`,
      ['System Admin', 'admin@trustvault.test', adminHash]
    );
    adminInfo = adminInsert.rows[0];
    const loginAdmin = await adminAgent.login({
      email: 'admin@trustvault.test',
      password: 'AdminPass123!',
    });
    expect(loginAdmin.status).toBe(200);
    expect(loginAdmin.body.user.role).toBe('admin');
  });

  afterAll(async () => {
    await teardownTestApp();
  });

  describe('Authentication, Session, and CSRF Hardening', () => {
    it('rejects duplicate email registration (case-insensitive)', async () => {
      const dupAgent = new AuthenticatedAgent(app);
      const res = await dupAgent.register({
        name: 'Alice Clone',
        email: 'ALICE@trustvault.test',
        password: 'PasswordA123!',
      });
      expect(res.status).toBe(409);
    });

    it('rejects invalid login with generic error and logs exactly one LOGIN_SUCCESS on valid login', async () => {
      const tempAgent = new AuthenticatedAgent(app);
      const badRes = await tempAgent.login({
        email: 'alice@trustvault.test',
        password: 'WrongPassword!',
      });
      expect(badRes.status).toBe(401);
      expect(badRes.body.error).toBe('Invalid email or password.');

      const beforeCount = await pool.query(
        `SELECT COUNT(*)::int AS count FROM audit_logs WHERE actor_id = $1 AND action = 'LOGIN_SUCCESS'`,
        [userAInfo.id]
      );

      const goodRes = await tempAgent.login({
        email: 'alice@trustvault.test',
        password: 'PasswordA123!',
      });
      expect(goodRes.status).toBe(200);

      const afterCount = await pool.query(
        `SELECT COUNT(*)::int AS count FROM audit_logs WHERE actor_id = $1 AND action = 'LOGIN_SUCCESS'`,
        [userAInfo.id]
      );
      expect(afterCount.rows[0].count).toBe(beforeCount.rows[0].count + 1);

      const logoutRes = await tempAgent.logout();
      expect(logoutRes.status).toBe(200);

      const meAfterLogout = await tempAgent.get('/api/auth/me');
      expect(meAfterLogout.status).toBe(401);
    });

    it('enforces CSRF token validation on mutating requests', async () => {
      const res = await userA.agent.post('/api/documents/00000000-0000-4000-8000-000000000000/share').send({
        recipientEmail: 'bob@trustvault.test',
        permission: 'view',
      });
      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/CSRF/i);
    });
  });

  describe('Secure Upload & Input Validation', () => {
    it('rejects unauthenticated uploads, spoofed extensions, and path traversal filenames', async () => {
      const anonCsrf = await request.agent(app).get('/api/auth/csrf-token');
      const unauthRes = await request(app)
        .post('/api/documents')
        .set('Cookie', anonCsrf.headers['set-cookie'])
        .set('X-CSRF-Token', anonCsrf.body.csrfToken)
        .attach('file', SAMPLE_TXT_BYTES, 'secret.txt');
      expect(unauthRes.status).toBe(401);

      const htmlRes = await userA
        .post('/api/documents')
        .attach('file', Buffer.from('<script>alert(1)</script>'), {
          filename: 'xss.html',
          contentType: 'text/html',
        });
      expect(htmlRes.status).toBe(400);

      const spoofedPdf = await userA
        .post('/api/documents')
        .attach('file', Buffer.from('not-a-real-pdf'), {
          filename: 'fake.pdf',
          contentType: 'application/pdf',
        });
      expect(spoofedPdf.status).toBe(400);

      // Validate server-side path traversal rejection (both direct validator and HTTP upload with '..')
      expect(() =>
        validateUploadedFile({
          originalname: '../../etc/passwd.txt',
          mimetype: 'text/plain',
          size: SAMPLE_TXT_BYTES.length,
          buffer: SAMPLE_TXT_BYTES,
        })
      ).toThrow(/path separators|traversal/i);

      const dotDotRes = await userA
        .post('/api/documents')
        .attach('file', SAMPLE_TXT_BYTES, {
          filename: '..passwd.txt',
          contentType: 'text/plain',
        });
      expect(dotDotRes.status).toBe(400);

      // Even if a multipart parser strips directory segments from '../../etc/passwd.txt',
      // the stored filename and storage_path must never contain traversal segments.
      const boundary = '----TrustVaultBoundary123';
      const rawMultipart = [
        `--${boundary}`,
        'Content-Disposition: form-data; name="file"; filename="../../etc/passwd.txt"',
        'Content-Type: text/plain',
        '',
        SAMPLE_TXT_BYTES.toString('utf8'),
        `--${boundary}--`,
        '',
      ].join('\r\n');

      const traversalRes = await userA
        .post('/api/documents')
        .set('Content-Type', `multipart/form-data; boundary=${boundary}`)
        .send(rawMultipart);
      expect([201, 400]).toContain(traversalRes.status);
      if (traversalRes.status === 201) {
        expect(traversalRes.body.document.original_filename).toBe('passwd.txt');
        expect(traversalRes.body.document.storage_path).toBeUndefined();
      }
    });
  });

  describe('G1 — Unauthorized Access Prevention', () => {
    let privateDocId;

    beforeAll(async () => {
      const uploadRes = await userA
        .post('/api/documents')
        .field('owner_id', userCInfo.id) // Attempted owner spoofing
        .attach('file', SAMPLE_PDF_BYTES, {
          filename: 'alice-private.pdf',
          contentType: 'application/pdf',
        });

      expect(uploadRes.status).toBe(201);
      expect(uploadRes.body.document.owner_id).toBe(userAInfo.id);
      expect(uploadRes.body.document.storage_path).toBeUndefined();
      privateDocId = uploadRes.body.document.id;
    });

    it('blocks unauthenticated users from all private document endpoints', async () => {
      const endpoints = [
        '/api/documents/owned',
        '/api/documents/shared',
        `/api/documents/${privateDocId}`,
        `/api/documents/${privateDocId}/view`,
        `/api/documents/${privateDocId}/download`,
      ];
      for (const url of endpoints) {
        const res = await request(app).get(url);
        expect(res.status).toBe(401);
      }
    });

    it('blocks User C (attacker) from accessing User A private document by ID or direct API', async () => {
      const malformedRes = await userC.get('/api/documents/not-a-valid-uuid');
      expect(malformedRes.status).toBe(400);

      const metaRes = await userC.get(`/api/documents/${privateDocId}`);
      expect(metaRes.status).toBe(404);

      const viewRes = await userC.get(`/api/documents/${privateDocId}/view`);
      expect(viewRes.status).toBe(404);

      const downloadRes = await userC.get(`/api/documents/${privateDocId}/download`);
      expect(downloadRes.status).toBe(404);

      const sharedList = await userC.get('/api/documents/shared');
      expect(sharedList.status).toBe(200);
      expect(sharedList.body.documents).toHaveLength(0);
    });

    it('blocks User B from documents not shared with them', async () => {
      const res = await userB.get(`/api/documents/${privateDocId}/view`);
      expect(res.status).toBe(404);
    });
  });

  describe('G2 & G3 — Permission Enforcement and Immediate Revocation', () => {
    let sharedDocId;
    let firstShareId;

    beforeAll(async () => {
      const uploadRes = await userA
        .post('/api/documents')
        .attach('file', SAMPLE_TXT_BYTES, {
          filename: 'board-memo.txt',
          contentType: 'text/plain',
        });
      expect(uploadRes.status).toBe(201);
      sharedDocId = uploadRes.body.document.id;
    });

    it('enforces VIEW permission (allows view with no-store, denies download with 403)', async () => {
      const shareRes = await userA.post(`/api/documents/${sharedDocId}/share`).send({
        recipientEmail: 'bob@trustvault.test',
        permission: 'view',
      });
      expect(shareRes.status).toBe(201);
      firstShareId = shareRes.body.share.id;

      // View succeeds
      const viewRes = await userB.get(`/api/documents/${sharedDocId}/view`);
      expect(viewRes.status).toBe(200);
      expect(viewRes.headers['cache-control']).toContain('no-store');
      expect(viewRes.headers['content-disposition']).toMatch(/^inline;/);
      expect(viewRes.text).toContain('Confidential TrustVault Financial Report');

      // Download MUST be rejected with 403
      const dlRes = await userB.get(`/api/documents/${sharedDocId}/download`);
      expect(dlRes.status).toBe(403);

      // Recipient cannot escalate their own permission
      const escalateRes = await userB
        .patch(`/api/documents/${sharedDocId}/shares/${firstShareId}`)
        .send({ permission: 'download' });
      expect(escalateRes.status).toBe(403);
    });

    it('immediately blocks User B after revocation and creates a fresh grant on re-share', async () => {
      const revokeRes = await userA.delete(
        `/api/documents/${sharedDocId}/shares/${firstShareId}`
      );
      expect(revokeRes.status).toBe(200);

      // Immediate refusal on previously valid URLs/IDs
      const metaAfterRevoke = await userB.get(`/api/documents/${sharedDocId}`);
      expect(metaAfterRevoke.status).toBe(403);

      const viewAfterRevoke = await userB.get(`/api/documents/${sharedDocId}/view`);
      expect(viewAfterRevoke.status).toBe(403);

      const dlAfterRevoke = await userB.get(`/api/documents/${sharedDocId}/download`);
      expect(dlAfterRevoke.status).toBe(403);

      // Shared With Me must no longer list the revoked document
      const sharedList = await userB.get('/api/documents/shared');
      expect(sharedList.body.documents.find((d) => d.id === sharedDocId)).toBeUndefined();

      // Re-sharing creates a brand-new share row without reviving the old revoked grant
      const reshareRes = await userA.post(`/api/documents/${sharedDocId}/share`).send({
        recipientEmail: 'bob@trustvault.test',
        permission: 'download',
      });
      expect(reshareRes.status).toBe(201);
      expect(reshareRes.body.share.id).not.toBe(firstShareId);

      // Verify old share row still has revoked_at set in DB
      const oldShareRow = await pool.query(
        'SELECT revoked_at FROM document_shares WHERE id = $1',
        [firstShareId]
      );
      expect(oldShareRow.rows[0].revoked_at).not.toBeNull();

      // Now DOWNLOAD permission allows both view and download
      const dlAllowed = await userB.get(`/api/documents/${sharedDocId}/download`);
      expect(dlAllowed.status).toBe(200);
      expect(dlAllowed.headers['content-disposition']).toMatch(/^attachment;/);
    });
  });

  describe('G4 — Owner-Only Controls & Admin Privileges', () => {
    let docId;
    let bobShareId;

    beforeAll(async () => {
      const up = await userA
        .post('/api/documents')
        .attach('file', SAMPLE_PDF_BYTES, {
          filename: 'owner-only-test.pdf',
          contentType: 'application/pdf',
        });
      docId = up.body.document.id;

      const sh = await userA.post(`/api/documents/${docId}/share`).send({
        recipientEmail: 'bob@trustvault.test',
        permission: 'download',
      });
      bobShareId = sh.body.share.id;
    });

    it('prevents recipient User B from sharing, revoking, or deleting User A document', async () => {
      const shareAttempt = await userB.post(`/api/documents/${docId}/share`).send({
        recipientEmail: 'charlie@trustvault.test',
        permission: 'download',
      });
      expect(shareAttempt.status).toBe(403);

      const revokeAttempt = await userB.delete(`/api/documents/${docId}/shares/${bobShareId}`);
      expect(revokeAttempt.status).toBe(403);

      const deleteAttempt = await userB.delete(`/api/documents/${docId}`);
      expect(deleteAttempt.status).toBe(403);
    });

    it('enforces strict admin role boundaries', async () => {
      const userAdminAttempt = await userA.get('/api/admin/overview');
      expect(userAdminAttempt.status).toBe(403);

      const adminOverview = await adminAgent.get('/api/admin/overview');
      expect(adminOverview.status).toBe(200);
      expect(adminOverview.body.overview.chainVerification.valid).toBe(true);

      // Admin cannot bypass confidentiality to read unshared private documents
      const adminSnooping = await adminAgent.get(`/api/documents/${docId}/download`);
      expect(adminSnooping.status).toBe(404);
    });

    it('allows owner to soft-delete document and immediately blocks all future access', async () => {
      const delRes = await userA.delete(`/api/documents/${docId}`);
      expect(delRes.status).toBe(200);

      const bobAfterDel = await userB.get(`/api/documents/${docId}/view`);
      expect(bobAfterDel.status).toBe(404);

      const aliceAfterDel = await userA.get(`/api/documents/${docId}`);
      expect(aliceAfterDel.status).toBe(404);
    });
  });

  describe('G5 — Audit Logging & Cryptographic Hash-Chain Integrity', () => {
    it('prevents unauthorized users from reading document audit logs or generating false success logs', async () => {
      const up = await userA
        .post('/api/documents')
        .attach('file', SAMPLE_TXT_BYTES, {
          filename: 'audit-target.txt',
          contentType: 'text/plain',
        });
      const docId = up.body.document.id;

      await userA.post(`/api/documents/${docId}/share`).send({
        recipientEmail: 'bob@trustvault.test',
        permission: 'view',
      });

      // User B tries unauthorized download (403) and audit read (403)
      const badDl = await userB.get(`/api/documents/${docId}/download`);
      expect(badDl.status).toBe(403);

      const badAuditB = await userB.get(`/api/documents/${docId}/audit`);
      expect(badAuditB.status).toBe(403);

      const badAuditC = await userC.get(`/api/documents/${docId}/audit`);
      expect(badAuditC.status).toBe(404);

      // Verify zero DOCUMENT_DOWNLOAD audit entries were logged for this doc
      const dlLogs = await pool.query(
        `SELECT COUNT(*)::int AS count FROM audit_logs WHERE document_id = $1 AND action = 'DOCUMENT_DOWNLOAD'`,
        [docId]
      );
      expect(dlLogs.rows[0].count).toBe(0);

      // Owner can inspect audit logs for their document
      const ownerAudit = await userA.get(`/api/documents/${docId}/audit`);
      expect(ownerAudit.status).toBe(200);
      expect(ownerAudit.body.logs.map((l) => l.action)).toEqual([
        'DOCUMENT_UPLOAD',
        'DOCUMENT_SHARE',
      ]);

      // Perform one view, one download (after permission upgrade), one revoke, and verify exact counts
      const shareRow = await pool.query(
        `SELECT id FROM document_shares WHERE document_id = $1 AND revoked_at IS NULL`,
        [docId]
      );
      const shareId = shareRow.rows[0].id;
      await userB.get(`/api/documents/${docId}/view`);
      await userA.patch(`/api/documents/${docId}/shares/${shareId}`).send({ permission: 'download' });
      await userB.get(`/api/documents/${docId}/download`);
      await userA.delete(`/api/documents/${docId}/shares/${shareId}`);

      const actionCounts = await pool.query(
        `SELECT action, COUNT(*)::int AS count FROM audit_logs WHERE document_id = $1 GROUP BY action`,
        [docId]
      );
      const countMap = Object.fromEntries(actionCounts.rows.map((r) => [r.action, r.count]));
      expect(countMap.DOCUMENT_UPLOAD).toBe(1);
      expect(countMap.DOCUMENT_SHARE).toBe(1);
      expect(countMap.DOCUMENT_VIEW).toBe(1);
      expect(countMap.SHARE_PERMISSION_CHANGE).toBe(1);
      expect(countMap.DOCUMENT_DOWNLOAD).toBe(1);
      expect(countMap.SHARE_REVOKE).toBe(1);

      // User C's /api/audit/my must never expose User A's document audit entries
      const userCAudit = await userC.get('/api/audit/my');
      expect(userCAudit.status).toBe(200);
      expect(userCAudit.body.logs.some((l) => l.document_id === docId)).toBe(false);
    });

    it('blocks UPDATE and DELETE on audit_logs via PostgreSQL triggers', async () => {
      await expect(
        pool.query(`UPDATE audit_logs SET action = 'LOGIN_SUCCESS' WHERE id = 1`)
      ).rejects.toThrow(/append-only/i);

      await expect(
        pool.query(`DELETE FROM audit_logs WHERE id = 1`)
      ).rejects.toThrow(/append-only/i);
    });

    it('maintains a valid hash chain under concurrent operations', async () => {
      const uploads = await Promise.all([
        userA.post('/api/documents').attach('file', SAMPLE_TXT_BYTES, 'concurrent-1.txt'),
        userA.post('/api/documents').attach('file', SAMPLE_TXT_BYTES, 'concurrent-2.txt'),
        userB.post('/api/documents').attach('file', SAMPLE_TXT_BYTES, 'concurrent-3.txt'),
      ]);
      for (const res of uploads) {
        expect(res.status).toBe(201);
      }

      const verifyRes = await userA.get('/api/audit/verify');
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.verification.valid).toBe(true);
      expect(verifyRes.body.verification.totalEntries).toBeGreaterThan(5);
    });

    it('detects hash-chain tampering when an entry is altered', async () => {
      // Simulate privileged DB compromise bypassing trigger temporarily inside test DB
      await pool.query('ALTER TABLE audit_logs DISABLE TRIGGER trg_audit_logs_prevent_update');
      await pool.query(
        `UPDATE audit_logs SET metadata = '{"tampered":true}'::jsonb WHERE id = 1`
      );
      await pool.query('ALTER TABLE audit_logs ENABLE TRIGGER trg_audit_logs_prevent_update');

      const result = await verifyAuditChain(pool);
      expect(result.valid).toBe(false);
      expect(result.brokenAtId).toBe(1);
    });
  });
});
