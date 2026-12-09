# TrustVault Threat Model (`THREATS.md`)

## 1. Assets Being Protected

1. **Confidential Documents**: File contents stored in the private Supabase Storage bucket and metadata in PostgreSQL (`documents`).
2. **Authorization State**: Ownership records (`documents.owner_id`) and active share grants (`document_shares` where `revoked_at IS NULL`).
3. **User Credentials & Sessions**: `bcrypt` password hashes (`users.password_hash`), server-side session records (`session`), and CSRF tokens.
4. **Audit Integrity**: Append-only SHA-256 hash-chained records (`audit_logs`).

## 2. Attacker Assumptions

- **External Unauthenticated Attacker**: Can send arbitrary HTTP requests, craft forged cookies/headers, and probe UUIDs.
- **Malicious Registered User (User C)**: Holds a valid session for their own account and attempts IDOR, path traversal, malicious uploads, or cross-tenant audit reading.
- **Curious or Revoked Recipient (User B)**: Previously held valid `view` or `download` access to a document and attempts to download with `view`-only rights, escalate permissions, share with others, or reuse old IDs/URLs after revocation.
- **Compromised Client/Browser**: Attempts to tamper with request bodies (`owner_id`, `role`, `actor_id`) or bypass React UI controls.

---

## 3. Threat Analysis & Mitigations

### 1. IDOR (Insecure Direct Object Reference) & Unauthorized Document Access (G1)
- **Attack Scenario**: User C changes `:id` in `/api/documents/:id`, `/view`, or `/download` to User A's document UUID.
- **Security Control**: Centralized `authorizeDocument` middleware queries PostgreSQL on every request for `owner_id === req.user.id` or an active share (`revoked_at IS NULL`, `deleted_at IS NULL`). Unrelated users receive `404 Not Found` to conceal document existence.
- **Implementation**: `backend/src/middleware/authorize.js`, `backend/src/routes/documentRoutes.js`.
- **Verification**: `G1 — Unauthorized Access Prevention` in `backend/tests/security.test.js`.
- **Remaining Limitations**: UUID v4 brute-force is infeasible, and `404` responses prevent existence enumeration; however, a former recipient whose share was revoked receives `403` (they already knew the UUID).

### 2. Privilege Escalation (`owner_id` / `role` Spoofing & Recipient Overreach) (G3, G4)
- **Attack Scenario**: Attacker submits `role: "admin"` during `/register`, `owner_id: <victim>` during upload, or attempts `PATCH /shares/:shareId` / `POST /share` / `DELETE` as a recipient.
- **Security Control**: `authService.registerUser` hardcodes `role = 'user'`; `uploadDocument` derives `ownerId` strictly from `req.user.id`; `authorizeDocument('owner_only')` enforces ownership on share, revoke, delete, and document audit endpoints; `requireRole('admin')` guards `/api/admin/*`.
- **Implementation**: `backend/src/services/authService.js`, `backend/src/middleware/authorize.js`, `backend/src/middleware/auth.js`.
- **Verification**: `G3` and `G4` test suites in `backend/tests/security.test.js`.
- **Remaining Limitations**: Admin promotion requires direct SQL access to PostgreSQL.

### 3. Revocation Bypass & Direct URL Attacks (G2)
- **Attack Scenario**: User B copies `/api/documents/:id/view` or `/download` URL while authorized, then replays it after User A revokes access; or attempts to access Supabase Storage directly.
- **Security Control**: Storage bucket is strictly private; `storage_path` is never returned in API responses; no long-lived signed URLs are issued; all file streams pass through `/view` or `/download` after fresh DB checks; responses include `Cache-Control: no-store, no-cache, must-revalidate, private`.
- **Implementation**: `backend/src/middleware/authorize.js`, `backend/src/config/storage.js`, `backend/src/routes/documentRoutes.js`.
- **Verification**: `G2 — Permission Enforcement and Immediate Revocation` in `backend/tests/security.test.js`.
- **Remaining Limitations**: Revocation prevents any future server-side access, but cannot cryptographically erase bytes a previously authorized user already downloaded, screenshotted, or copied locally.

### 4. Session Theft & Session Fixation
- **Attack Scenario**: Attacker steals tokens from `localStorage` via XSS or fixes a pre-login session ID.
- **Security Control**: No tokens are stored in `localStorage`. Sessions live in PostgreSQL (`connect-pg-simple`), cookies are `HttpOnly`, `Secure` in production, and `req.session.regenerate()` runs on login and registration.
- **Implementation**: `backend/src/app.js`, `backend/src/routes/authRoutes.js`, `frontend/src/context/AuthContext.jsx`.
- **Verification**: Auth & logout tests in `backend/tests/security.test.js`.
- **Remaining Limitations**: If TLS is misconfigured in a custom proxy, `Secure` cookies could fail or be exposed; Render enforces HTTPS in production.

### 5. Cross-Site Request Forgery (CSRF)
- **Attack Scenario**: Malicious third-party site triggers a `POST` or `DELETE` against TrustVault while the user holds a valid session cookie (especially when `SameSite=None` is enabled for cross-origin Render hosting).
- **Security Control**: Synchronizer-token CSRF middleware (`verifyCsrfToken`) requires a session-bound, timing-safe `X-CSRF-Token` header on all `POST`, `PUT`, `PATCH`, and `DELETE` requests, paired with a strict CORS allowlist.
- **Implementation**: `backend/src/middleware/csrf.js`, `backend/src/app.js`, `frontend/src/api/client.js`.
- **Verification**: CSRF rejection test (`403`) in `backend/tests/security.test.js`.
- **Remaining Limitations**: Relies on CORS preventing unauthorized origins from reading `/api/auth/csrf-token`.

### 6. Cross-Site Scripting (XSS)
- **Attack Scenario**: Attacker uploads `.html` or `.svg` containing `<script>` tags and tricks a victim into viewing it inline.
- **Security Control**: Strict file allowlist blocks `.html`, `.htm`, `.svg`, and script files; `X-Content-Type-Options: nosniff` prevents MIME sniffing; Helmet sets CSP (`frame-ancestors 'none'`); React escapes rendered text by default.
- **Implementation**: `backend/src/utils/fileValidation.js`, `backend/src/app.js`, `backend/src/routes/documentRoutes.js`.
- **Verification**: HTML upload rejection test (`400`) in `backend/tests/security.test.js`.
- **Remaining Limitations**: PDFs with embedded JS rely on the browser's built-in PDF sandbox when previewed in an iframe.

### 7. SQL Injection
- **Attack Scenario**: Attacker injects SQL payloads into email, name, UUID params, or query filters.
- **Security Control**: All SQL queries use parameterized `$1, $2, ...` placeholders via `pg`; UUID parameters are validated by Zod before hitting PostgreSQL.
- **Implementation**: All files in `backend/src/services/` and `backend/src/middleware/validate.js`.
- **Verification**: Malformed UUID rejection (`400`) and input validation tests in `backend/tests/security.test.js`.
- **Remaining Limitations**: None known at the query layer.

### 8. Malicious File Upload & Path Traversal
- **Attack Scenario**: Attacker uploads disguised executables (`.exe` renamed to `.pdf`) or filenames like `../../etc/passwd.txt`.
- **Security Control**: `validateUploadedFile` enforces 10 MB size cap, extension allowlist, MIME match, and binary magic-byte signatures (`%PDF-`, PNG header, JPEG SOI, ZIP header for `.docx`, null-byte exclusion for `.txt`/`.csv`). `sanitizeOriginalFilename` rejects `..` and separators, and `storage_path` is always generated as `vault/<ownerId>/<random-uuid><ext>`.
- **Implementation**: `backend/src/utils/fileValidation.js`.
- **Verification**: Spoofed PDF, HTML upload, `..passwd.txt`, and `validateUploadedFile` traversal tests in `backend/tests/security.test.js`.
- **Remaining Limitations**: Does not run an external antivirus/clamAV engine against zero-day macro payloads inside `.docx` files.

### 9. Audit Log Tampering & Concurrent Chain Corruption (G5)
- **Attack Scenario**: Application bug or attacker tries to `UPDATE`/`DELETE` audit rows, inspect another user's audit trail, or race concurrent writes to fork the SHA-256 hash chain.
- **Security Control**:
  - Transactional writes (`withTransaction`) combine each operation with its audit entry.
  - `LOCK TABLE audit_logs IN SHARE ROW EXCLUSIVE MODE` serializes chain appends across concurrent transactions.
  - Canonical JSON serialization ensures deterministic hashing across PostgreSQL `JSONB` key normalization.
  - `BEFORE UPDATE` and `BEFORE DELETE` triggers reject mutations; no update/delete audit API exists.
  - `GET /api/documents/:id/audit` is owner-only; `/api/audit/my` is scoped to owned docs + own logins.
- **Implementation**: `backend/migrations/002_audit_immutability_and_indexes.sql`, `backend/src/services/auditService.js`, `backend/src/routes/auditRoutes.js`.
- **Verification**: Trigger mutation tests, concurrent upload chain verification, tampering detection test, and audit access control tests in `backend/tests/security.test.js`.
- **Remaining Limitations (Trust Assumptions)**: If an attacker obtains superuser / Supabase project-owner database credentials, they can run `ALTER TABLE ... DISABLE TRIGGER` or rewrite the entire hash chain from genesis. Mitigating this requires: (a) running the app with a restricted non-superuser PostgreSQL role lacking `UPDATE`/`DELETE`/DDL privileges on `audit_logs`, and (b) optionally exporting periodic hash checkpoints to external WORM storage.
