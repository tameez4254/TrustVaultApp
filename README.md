# TrustVault — Confidential Document Sharing Platform

TrustVault is a security-first confidential document-sharing web application engineered around zero-trust server-side authorization, private object storage, immediate permission revocation, and a tamper-evident SHA-256 audit log chain.


---

## Problem Statement

Conventional file-sharing tools often rely on obscurity (unguessable public URLs), client-side UI gating, or long-lived pre-signed download links that continue working after an owner revokes access. TrustVault eliminates these risks by keeping every document private by default, verifying permissions against PostgreSQL on every single request, streaming files exclusively through authenticated backend endpoints, and recording every security-relevant event in an append-only cryptographic audit chain.

---

## Key Features

- **Authentication & Sessions**: `bcrypt` password hashing (cost 12), HTTP-only cookies, PostgreSQL-backed session persistence (`connect-pg-simple`), session regeneration on login/registration, and synchronizer-token CSRF protection.
- **Private-by-Default Uploads**: Strict file allowlist (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.txt`, `.csv`, `.docx`), MIME + magic-byte signature verification, path-traversal prevention, unpredictable UUID storage keys, and non-public Supabase Storage bucket.
- **Owner-Controlled Sharing & Immediate Revocation**: Grant `view` or `download` permissions to registered users; `view` strictly blocks `/download` (`403 Forbidden`); revoking a share updates PostgreSQL immediately and blocks previously valid document IDs/URLs on the next request.
- **Tamper-Evident Audit Chain**: Transactional SHA-256 hash-chained `audit_logs` serialized via PostgreSQL table locking (`LOCK TABLE audit_logs IN SHARE ROW EXCLUSIVE MODE`), protected by `BEFORE UPDATE` and `BEFORE DELETE` database triggers, with an audit-chain verification endpoint (`GET /api/audit/verify`).
- **Role-Separated Governance**: Owners inspect audit trails for their own documents; administrators access system-wide audit visibility (`/api/admin/audit`) without bypassing private document confidentiality.

---

## Tech Stack

- **Frontend**: React 18, Vite, Tailwind CSS, Axios, React Router DOM, Lucide Icons
- **Backend**: Node.js, Express.js, Zod, Multer 2.x, Helmet, CORS, `express-session`, `connect-pg-simple`, `express-rate-limit`, `bcrypt`
- **Database**: Supabase PostgreSQL (`pg` + SQL migrations)
- **Storage**: Supabase Private Storage Bucket (`@supabase/supabase-js`)
- **Testing**: Vitest, Supertest, `@electric-sql/pglite` (in-process PostgreSQL engine for integration testing)

---

## Project Architecture

```text
Project_S/
├── backend/
│   ├── migrations/
│   │   ├── 001_initial_schema.sql
│   │   └── 002_audit_immutability_and_indexes.sql
│   ├── src/
│   │   ├── config/          # env.js, db.js, storage.js
│   │   ├── middleware/      # auth.js, authorize.js, csrf.js, rateLimit.js, validate.js, errorHandler.js
│   │   ├── routes/          # authRoutes.js, documentRoutes.js, shareRoutes.js, auditRoutes.js, adminRoutes.js
│   │   ├── services/        # authService.js, documentService.js, shareService.js, auditService.js
│   │   ├── utils/           # fileValidation.js, migrate.js
│   │   ├── app.js
│   │   └── server.js
│   └── tests/               # security.test.js (G1-G5 integration suite)
├── frontend/
│   └── src/
│       ├── api/             # Axios client with credentials + X-CSRF-Token interceptor
│       ├── context/         # Server-session AuthContext (no localStorage tokens)
│       ├── components/      # Layout, ProtectedRoute, StatusBadge
│       └── pages/           # All 12 required views
├── render.yaml              # Render Blueprint (Web Service + Static Site)
├── .env.example
├── THREATS.md
├── PROMPTS.md
└── SECURITY_TEST_REPORT.md
```

---

## Installation & Local Setup

### 1. Prerequisites
- Node.js 20+
- A Supabase project (PostgreSQL database + a **private** Storage bucket named `trustvault-documents`)

### 2. Install Dependencies
```bash
cd backend && npm install
cd ../frontend && npm install
```

### 3. Configure Environment Variables
Copy `.env.example` into `backend/.env` and `frontend/.env.example` into `frontend/.env` and populate your Supabase values:

**`backend/.env`**:
```env
NODE_ENV=development
PORT=5000
FRONTEND_URL=http://localhost:5173
TRUST_PROXY=0
CROSS_SITE_COOKIES=false
SESSION_SECRET=replace-with-at-least-32-character-random-secret-key
SESSION_MAX_AGE_MS=86400000
DATABASE_URL=postgresql://postgres:[YOUR-PASSWORD]@db.[YOUR-PROJECT-REF].supabase.co:5432/postgres
DATABASE_SSL=true
SUPABASE_URL=https://[YOUR-PROJECT-REF].supabase.co
SUPABASE_SERVICE_ROLE_KEY=replace-with-supabase-service-role-key
SUPABASE_STORAGE_BUCKET=trustvault-documents
```

**`frontend/.env`**:
```env
VITE_API_BASE_URL=http://localhost:5000
```

### 4. Run Database Migrations
```bash
cd backend
npm run migrate
```

### 5. Run Locally
```bash
# Terminal 1 (Backend)
cd backend && npm run dev

# Terminal 2 (Frontend)
cd frontend && npm run dev
```

---

## Running Security Tests

```bash
cd backend
npm test
```

By default in `NODE_ENV=test`, the suite runs against an in-process PostgreSQL engine (`@electric-sql/pglite`) executing full SQL migrations, triggers, foreign keys, partial unique indexes, and transactions. To run against an external PostgreSQL database instead, set `TEST_DATABASE_URL` before running `npm test`.

---

## Demo Account Setup (No Hardcoded Credentials)

Never commit real passwords or service keys. To create demo users locally or in staging:
1. Register regular user accounts (`Alice`, `Bob`, `Charlie`) via `/register` or `POST /api/auth/register`.
2. To promote an existing user to `admin` for governance verification, run a parameterized SQL update in your Supabase SQL Editor:
   ```sql
   UPDATE users SET role = 'admin' WHERE email = 'admin@yourdomain.com';
   ```

---

## API Reference

### Health
- `GET /api/health` — Checks server & PostgreSQL connectivity.

### Authentication
- `GET /api/auth/csrf-token` — Issues/returns session-bound CSRF token.
- `POST /api/auth/register` — Registers a new user (`role` forced to `user`).
- `POST /api/auth/login` — Authenticates user, regenerates session, logs `LOGIN_SUCCESS`.
- `POST /api/auth/logout` — Destroys server session and clears cookie.
- `GET /api/auth/me` — Returns authenticated user profile from PostgreSQL session.

### Documents
- `POST /api/documents` — Authenticated multipart upload (`file` field) to private storage.
- `GET /api/documents/dashboard` — Aggregate counts and recent user-scoped audit events.
- `GET /api/documents/owned` — Lists active documents owned by the user.
- `GET /api/documents/shared` — Lists documents actively shared with the user.
- `GET /api/documents/:id` — Returns metadata (owner or active share only).
- `GET /api/documents/:id/view` — Streams inline preview (`Cache-Control: no-store`, logs `DOCUMENT_VIEW`).
- `GET /api/documents/:id/download` — Streams download (`download` share or owner only, logs `DOCUMENT_DOWNLOAD`).
- `DELETE /api/documents/:id` — Owner-only soft delete + revokes active shares + removes storage object.

### Sharing (Owner-Only)
- `POST /api/documents/:id/share` — Grants `view` or `download` access by registered email.
- `GET /api/documents/:id/shares` — Lists active and historical shares for the document.
- `PATCH /api/documents/:id/shares/:shareId` — Updates an active share's permission.
- `DELETE /api/documents/:id/shares/:shareId` — Immediately revokes access (`revoked_at = NOW()`).

### Audit & Admin
- `GET /api/audit/my` — Audit events for documents owned by the user + own logins.
- `GET /api/audit/verify` — Verifies the SHA-256 hash chain from genesis to latest entry.
- `GET /api/documents/:id/audit` — Owner-only audit history for a specific document.
- `GET /api/admin/overview` — Admin-only system stats and hash-chain verification.
- `GET /api/admin/audit` — Admin-only global audit trail.
- `GET /api/admin/users` — Admin-only registered user list.

---

## Deployment (Render + Supabase)

1. **Supabase**:
   - Create a PostgreSQL database and obtain `DATABASE_URL`.
   - Create a **private** Storage bucket named `trustvault-documents` (do NOT toggle Public).
   - Keep `SUPABASE_SERVICE_ROLE_KEY` strictly on the backend.
   - *(Recommended hardening)* Create a least-privilege application PostgreSQL role that has `SELECT, INSERT` (no `UPDATE, DELETE, TRUNCATE`) on `audit_logs`.
2. **Render**:
   - Connect your private GitHub repository and deploy using `render.yaml` (or configure two Render services manually: Web Service for `backend/` and Static Site for `frontend/` with rewrite `/* -> /index.html`).
   - Set `FRONTEND_URL` on the backend to your Render Static Site HTTPS URL.
   - Set `CROSS_SITE_COOKIES=true` and `TRUST_PROXY=1` on the backend so `HttpOnly; Secure; SameSite=None` session cookies work across Render subdomains.
   - Set `VITE_API_BASE_URL` on the frontend to your Render Web Service HTTPS URL.


- **Live Demo:** https://trustvaultapp-6.onrender.com/
