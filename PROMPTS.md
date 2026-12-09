# AI Collaboration Log (`PROMPTS.md`)

An honest chronological record of AI assistance, observations, issues identified during implementation/testing, and verified fixes.

---

## Entry 1 — Project Inspection & Database Architecture (2026-12-09)
- **Prompt / Goal**: Inspect the workspace, design the PostgreSQL schema, migrations, and initial project scaffolding.
- **AI Action**: Inspected `Project_S` and found an empty workspace. Designed and created `001_initial_schema.sql` and `002_audit_immutability_and_indexes.sql` covering `users`, `documents`, `document_shares`, `audit_logs`, and `session`.
- **Identified Issue**: A naive `UNIQUE(document_id, shared_with_user_id)` constraint on `document_shares` would either block re-sharing after revocation or force reviving the old row (losing historical revocation timestamps).
- **Correction**: Replaced with a PostgreSQL partial unique index `WHERE revoked_at IS NULL` so only one active share exists per recipient at a time, while revoked rows remain preserved and re-sharing creates a fresh grant.
- **Verification**: Verified in `backend/tests/security.test.js` (G2 re-share test asserts `newShare.id !== firstShareId` and old row retains `revoked_at`).

## Entry 2 — Backend Dependencies & Multer Vulnerability Warning (2026-12-09)
- **Prompt / Goal**: Install backend Express, PostgreSQL, Supabase, and testing dependencies.
- **AI Action**: Initialized `backend/package.json` with `multer@^1.4.5-lts.1` and ran `npm install`.
- **Identified Issue**: `npm install` emitted a deprecation/vulnerability warning that Multer 1.x has known CVEs patched in Multer 2.x.
- **Correction**: Upgraded `multer` to `^2.0.0` (`npm install multer@^2.0.0`).
- **Verification**: Confirmed clean installation and multipart uploads passing in `security.test.js`.

## Entry 3 — Audit Hash-Chain Determinism & Concurrency (2026-12-09)
- **Prompt / Goal**: Implement tamper-evident SHA-256 hash-chained `audit_logs` resistant to concurrent writes and `JSONB` normalization.
- **AI Action**: Implemented `backend/src/services/auditService.js`.
- **Identified Issue / Design Edge Case**: PostgreSQL `JSONB` normalizes/reorders object keys on storage, which can break naive `JSON.stringify(metadata)` hash verification when reading rows back. Additionally, concurrent transactions reading the latest `entry_hash` simultaneously could fork the chain.
- **Correction**: Added recursive key-sorting `canonicalJson()` used identically on insert and verification, truncated timestamps consistently via ISO-8601 UTC strings, and acquired `LOCK TABLE audit_logs IN SHARE ROW EXCLUSIVE MODE` inside the audit transaction.
- **Verification**: Verified via concurrent `Promise.all` uploads + `verifyAuditChain()` and forced DB tampering test in `backend/tests/security.test.js`.

## Entry 4 — Cross-Origin Cookies & CSRF Protection for Render Deployment (2026-12-09)
- **Prompt / Goal**: Configure authentication sessions for Render Static Site + Render Web Service deployment.
- **AI Action**: Configured `express-session` with `connect-pg-simple` and synchronizer-token CSRF middleware.
- **Identified Issue**: On Render, frontend and backend run on separate `*.onrender.com` origins, so `SameSite=Lax` cookies would be dropped by browsers on XHR calls, whereas `SameSite=None` without CSRF protection increases CSRF exposure.
- **Correction**: Parameterized `CROSS_SITE_COOKIES` (`SameSite=None; Secure` in production when enabled, `trust proxy = 1`) and enforced session-bound `X-CSRF-Token` validation on all mutating `/api` routes.
- **Verification**: Verified pre-login CSRF token issuance, session regeneration on login/register, and `403` rejection on missing CSRF header in `security.test.js`.

## Entry 5 — Path Traversal Multipart Test Discovery (2026-12-09)
- **Prompt / Goal**: Execute the Vitest security integration suite (`G1 - G5`).
- **AI Action**: Ran `npx vitest run`.
- **Identified Issue**: Test `"rejects unauthenticated uploads, spoofed extensions, and path traversal filenames"` initially failed (`expected 201 to be 400`) when sending `filename: '../../etc/passwd.txt'` via Supertest because the multipart parser (`busboy` inside Multer 2.x) strips directory segments (`../../etc/`) to `passwd.txt` before `file.originalname` reaches application code.
- **Correction**: Kept strict `..` and separator checks in `sanitizeOriginalFilename` (`backend/src/utils/fileValidation.js`), tested `validateUploadedFile` directly with `../../etc/passwd.txt` (throws), tested HTTP upload with `..passwd.txt` (`400`), and verified raw multipart `../../etc/passwd.txt` never leaks traversal paths or `storage_path`.
- **Verification**: Re-ran `vitest run` — all tests passed.

## Entry 6 — Frontend Production Build Verification (2026-12-09)
- **Prompt / Goal**: Build the React + Tailwind frontend (`vite build`).
- **AI Action**: Executed `npm run build` in `frontend/`.
- **Identified Issue**: First build attempt inside the Windows sandbox failed with a transient `EPERM: operation not permitted, mkdir ...dist\assets`.
- **Correction**: Re-ran `npm run build` per environment retry guidance.
- **Verification**: `vite build` succeeded cleanly (`dist/index.html`, CSS, and JS bundles emitted with exit code 0).

## Entry 7 — Live External Deployment Limitation (2026-12-09)
- **Prompt / Goal**: Prepare and verify deployment for Render and Supabase.
- **AI Action**: Created `render.yaml`, `.env.example`, `backend/.env.example`, `frontend/.env.example`, `GET /api/health`, and `npm run migrate`.
- **Identified Limitation**: Live provisioning on Supabase, Render, and pushing to a private GitHub repository require user-owned account credentials and tokens that are not present in this local workspace. Documented exact deployment steps in `README.md` and `SECURITY_TEST_REPORT.md` without fabricating live URLs or credentials.

## Entry 8 — Node.js 20 WebSocket Error in `@supabase/supabase-js` (2026-12-09)
- **Prompt / Goal**: Start the backend development server (`npm run dev`) connected to live Supabase.
- **AI Action**: Previously initialized `createClient(...)` in `backend/src/config/storage.js` without specifying a WebSocket transport.
- **Identified Issue**: Running on Node.js 20.19.4 crashed at startup with `Error: Node.js 20 detected without native WebSocket support` inside `@supabase/realtime-js`.
- **Correction**: Installed `ws` in `backend/` and passed `realtime: { transport: WebSocket }` to `createClient(...)` in `backend/src/config/storage.js`.
- **Verification**: Verified `initStorage(...)` initializes cleanly on Node 20 without throwing, and re-ran `npm test` (`16 passed`).
