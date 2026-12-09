# Security Test Report (`SECURITY_TEST_REPORT.md`)

## 1. Test Environment & Scope

- **Runner**: Vitest v2.1.9 + Supertest v7.0.0
- **Test File**: `backend/tests/security.test.js`
- **Database Engine**: In-process PostgreSQL WASM (`@electric-sql/pglite` v0.2.15) running full SQL migrations (`001_initial_schema.sql`, `002_audit_immutability_and_indexes.sql`), PL/pgSQL triggers, foreign keys, partial unique indexes, and PostgreSQL table locks.
- **Storage Driver**: `test-memory` object store (`backend/src/config/storage.js`) active solely under `NODE_ENV=test` when external Supabase credentials are absent.
- **Test Accounts**:
  - **User A** (`alice@trustvault.test`): Document Owner (`role: 'user'`)
  - **User B** (`bob@trustvault.test`): Authorized Recipient (`role: 'user'`)
  - **User C** (`charlie@trustvault.test`): Unauthorized Attacker (`role: 'user'`)
  - **Admin** (`admin@trustvault.test`): System Administrator (`role: 'admin'`, seeded directly in DB)

---

## 2. Executed Test Cases & Actual Results

Command executed: `npx vitest run --reporter=verbose` (in `backend/`)
Execution summary: **1 test file passed, 16 tests passed, 0 failed, 0 skipped** (Duration: 8.82s).

| Group | Test Case | Status | Verified Behavior |
| :--- | :--- | :--- | :--- |
| Auth & CSRF | `rejects duplicate email registration (case-insensitive)` | **PASS** | Returns `409 Conflict` for case-insensitive duplicate email; forces `role = 'user'` even if `role: 'admin'` is supplied. |
| Auth & CSRF | `rejects invalid login with generic error and logs exactly one LOGIN_SUCCESS on valid login` | **PASS** | Wrong password returns generic `401`; valid login logs 1 `LOGIN_SUCCESS`; logout destroys session (`401` on `/api/auth/me`). |
| Auth & CSRF | `enforces CSRF token validation on mutating requests` | **PASS** | Missing `X-CSRF-Token` on `POST` returns `403 Forbidden`. |
| Upload Validation | `rejects unauthenticated uploads, spoofed extensions, and path traversal filenames` | **PASS** | Unauthenticated upload returns `401`; `.html` and non-PDF disguised as `.pdf` return `400`; `..passwd.txt` returns `400`; direct validator rejects `../../etc/passwd.txt`; `storage_path` is never returned. |
| **G1** | `blocks unauthenticated users from all private document endpoints` | **PASS** | All `/api/documents/*` endpoints return `401` without session. |
| **G1** | `blocks User C (attacker) from accessing User A private document by ID or direct API` | **PASS** | Malformed ID returns `400`; User A's UUID returns `404` across metadata, `/view`, `/download`; `/shared` returns empty list. |
| **G1** | `blocks User B from documents not shared with them` | **PASS** | Unshared document returns `404` to User B. |
| **G2 & G3** | `enforces VIEW permission (allows view with no-store, denies download with 403)` | **PASS** | `GET /view` returns `200` with `Cache-Control: no-store` and `inline` disposition; `GET /download` returns `403`; recipient `PATCH` self-escalation returns `403`. |
| **G2 & G3** | `immediately blocks User B after revocation and creates a fresh grant on re-share` | **PASS** | Immediately after `DELETE .../shares/:shareId`, User B receives `403` on metadata, `/view`, and `/download`, and document disappears from `/shared`. Re-sharing inserts a new share ID while old row keeps `revoked_at`. |
| **G4** | `prevents recipient User B from sharing, revoking, or deleting User A document` | **PASS** | User B receives `403` on `POST /share`, `DELETE /shares/:shareId`, and `DELETE /documents/:id`. |
| **G4** | `enforces strict admin role boundaries` | **PASS** | Regular user receives `403` on `/api/admin/overview`; Admin receives `200` on `/api/admin/overview` and `404` on unshared private `/download`. |
| **G4** | `allows owner to soft-delete document and immediately blocks all future access` | **PASS** | Soft delete revokes active shares and causes `404` for all subsequent access attempts. |
| **G5** | `prevents unauthorized users from reading document audit logs or generating false success logs` | **PASS** | Failed download/audit attempts do not create `DOCUMENT_DOWNLOAD` entries; `/documents/:id/audit` returns `403` to User B and `404` to User C; exact count = 1 verified for upload, share, view, permission change, download, and revoke; `/api/audit/my` excludes User A's docs from User C. |
| **G5** | `blocks UPDATE and DELETE on audit_logs via PostgreSQL triggers` | **PASS** | SQL `UPDATE` and `DELETE` fail with `audit_logs is append-only`. |
| **G5** | `maintains a valid hash chain under concurrent operations` | **PASS** | Concurrent `Promise.all` uploads preserve valid `verifyAuditChain()` state (`valid: true`). |
| **G5** | `detects hash-chain tampering when an entry is altered` | **PASS** | Tampering with row 1 metadata causes `verifyAuditChain()` to return `valid: false, brokenAtId: 1`. |

### Frontend Build Verification
- Command: `npm run build` (in `frontend/`)
- Result: **PASS** — `vite build` compiled 1,665 modules and emitted production assets (`dist/index.html`, CSS, JS).

---

## 3. Vulnerabilities Identified & Fixed During Testing

1. **Multer 1.x Known CVEs**: Initial dependency install flagged Multer 1.x vulnerabilities; upgraded to `multer@^2.0.0`.
2. **Multipart Path-Prefix Stripping**: Observed that `busboy` (used internally by Multer 2.x) strips `../../etc/` directory segments from multipart `filename` before `file.originalname` reaches route handlers. Verified that `sanitizeOriginalFilename` independently rejects `..` and separators, `storage_path` is strictly UUID-generated (`vault/<ownerId>/<uuid><ext>`), and `..passwd.txt` returns `400`.
3. **JSONB Key Normalization**: Prevented potential SHA-256 hash verification drift across PostgreSQL `JSONB` storage by implementing deterministic recursive key-sorting (`canonicalJson`) for both insert and verification.

---

## 4. Remaining Limitations & Untested External Environments

- **Live Supabase & Render Deployment**: Automated integration tests ran locally against `@electric-sql/pglite` and the `test-memory` storage adapter because Supabase and Render credentials are not provisioned in this local environment. End-to-end live verification against Supabase PostgreSQL, Supabase private Storage, and Render HTTPS hosting remains to be executed once environment variables are configured.
- **Post-Download Copy Risk**: Revocation immediately blocks all future backend requests, but cannot erase data already downloaded or screenshotted by a previously authorized recipient.
- **Database Superuser Trust**: Trigger protections prevent application-level `UPDATE`/`DELETE` on `audit_logs`, but a privileged PostgreSQL superuser/owner can still disable triggers or rewrite the hash chain. Production deployments should use a least-privilege application database role.
