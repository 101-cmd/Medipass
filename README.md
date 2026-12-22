# MediPass

MediPass is a full-stack **Clinic Access Authorization Platform** built as an npm workspace monorepo with a **NestJS** API (`apps/api`) and a **Next.js** web application (`apps/web`).

It enables members (students, contract staff, employees, and others) to request clinic visits, approvers to review and approve requests, clinic staff to verify and check in single-use QR/short-code authorizations, and administrators to manage users, allowlists, authorizations, audit logs, reports, and organization settings.

---

## Tech Stack

- **Monorepo:** npm workspaces (`apps/api`, `apps/web`)
- **Backend (`apps/api`):** NestJS 12, Prisma 6, PostgreSQL (production / Supabase) & SQLite (local/E2E), Argon2, JWT + HTTP-only cookies with double-submit CSRF, Nodemailer, PDFKit, QRCode, Swagger
- **Frontend (`apps/web`):** Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS 4, React Hook Form, Zod, `@zxing/browser` (QR scanner)
- **Testing:** Jest (`apps/api`), full-stack E2E script (`scripts/e2e-fullstack.mjs`)
- **Deployment:** Vercel multi-service (`vercel.json`)

---

## Project Structure

```text
medipass/
├── apps/
│   ├── api/                 # NestJS REST API (/api/v1)
│   │   ├── prisma/          # PostgreSQL & SQLite schemas, migrations, seed & bootstrap scripts
│   │   ├── src/             # Auth, users, requests, approvals, authorizations, clinic, audit, settings, mail, notifications
│   │   └── test/            # Integration test suite
│   └── web/                 # Next.js frontend
│       └── src/
│           ├── app/         # App Router pages & /api/v1/[...path] proxy route
│           ├── components/  # Shared UI components
│           ├── hooks/       # Session hook
│           ├── lib/         # API client & formatting helpers
│           └── types/       # Shared frontend types
├── scripts/
│   └── e2e-fullstack.mjs    # Full-stack E2E verification script (SQLite)
├── package.json             # Root workspace scripts
└── vercel.json              # Vercel multi-service deployment config
```

---

## Prerequisites

- **Node.js** `>=24.9.0` (Node 24.x recommended for both local and Vercel)
- **npm** (workspaces support)
- **PostgreSQL** (optional for local dev if using SQLite)

---

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy the example environment templates and fill in your values:

```bash
# API
cp apps/api/.env.example apps/api/.env

# Web
cp apps/web/.env.example apps/web/.env
```

Key API variables (`apps/api/.env`):

| Variable | Description |
| --- | --- |
| `NODE_ENV` | `development` or `production` |
| `DATABASE_PROVIDER` | `sqlite` (local/E2E) or `postgresql` (production/Supabase) |
| `DATABASE_URL` | Database connection string (`file:./dev.db` for SQLite, pooled Postgres URL for production) |
| `DIRECT_URL` | Direct PostgreSQL URL for migrations (Supabase) |
| `JWT_ACCESS_SECRET` | Random secret for access tokens (must differ from refresh secret) |
| `JWT_REFRESH_SECRET` | Random secret for refresh tokens (must differ from access secret) |
| `TOKEN_ENCRYPTION_KEY` | Random encryption key (required in production) |
| `ADMIN_REGISTRATION_PASSCODE` | 12-character passcode for administrator self-registration |
| `WEB_ORIGIN` | Allowed CORS origin (e.g. `http://localhost:3000`) |
| `PUBLIC_APP_URL` | Public base URL used in emails and QR links |
| `MAIL_TRANSPORT` | `mock` (logs emails locally) or `nodemailer` / `smtp` |
| `MAIL_FROM` | Sender address (required when using SMTP in production) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | SMTP settings for production email delivery |

Key Web variables (`apps/web/.env`):

| Variable | Description |
| --- | --- |
| `API_PROXY_TARGET` | Backend URL proxied by `/api/v1/[...path]` in local/standalone runs (default: `http://localhost:4000`) |
| `API_URL` | Auto-bound on Vercel via `vercel.json` service binding |

### 3. Prepare the database

```bash
# Run migrations
npm run db:migrate

# Optional: seed development data
npm run db:seed

# Optional: bootstrap an initial administrator account
npm run bootstrap:admin -w apps/api
```

### 4. Run locally

Start both services in separate terminals from the repository root:

```bash
# Terminal 1 — API (http://localhost:4000)
npm run dev:api

# Terminal 2 — Web (http://localhost:3000)
npm run dev:web
```

Open **http://localhost:3000** in your browser.

When `NODE_ENV !== 'production'` (or `ENABLE_SWAGGER=true`), API documentation is available at **http://localhost:4000/api/docs**.

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev:api` | Start the NestJS API in watch mode |
| `npm run dev:web` | Start the Next.js frontend dev server |
| `npm run build` | Generate Prisma client and build both `apps/api` and `apps/web` |
| `npm run lint` | Run ESLint on `apps/api` and TypeScript typecheck (`tsc --noEmit`) on `apps/web` |
| `npm run test` | Run API tests (`apps/api`) |
| `npm run test:e2e` | Run the full-stack E2E suite against a fresh SQLite DB |
| `npm run db:migrate` | Run Prisma dev migrations |
| `npm run db:seed` | Seed the database |

> **Note:** `npm run test:e2e` expects built artifacts (`apps/api/dist` and `apps/web/.next`) and a Prisma client generated for SQLite (`DATABASE_PROVIDER=sqlite npm run generate -w apps/api`). Restore the default PostgreSQL client afterward with `npm run generate -w apps/api`.

---

## Roles & Authentication

- **Authentication:** HTTP-only `medipass_at` (access) and `medipass_rt` (refresh) cookies with a readable `medipass_csrf` double-submit CSRF header on mutating requests.
- **Self-Registration:**
  - Regular accounts (`MEMBER`) start as `PENDING_APPROVAL` until an administrator approves them or adds their email to the allowlist. Pre-listed emails are activated immediately.
  - Administrator accounts (`ADMIN`) require the configured `ADMIN_REGISTRATION_PASSCODE`.
- **Password Policy:**
  - **Non-admin accounts:** exactly **6 characters**, containing uppercase, lowercase, a digit, and a symbol.
  - **Administrator accounts:** at least **10 characters**, containing uppercase, lowercase, a digit, and a symbol.
- **Roles:** `REQUESTER`, `APPROVER`, `CLINIC`, `ADMIN`.

---

## Deployment (Vercel)

This repository includes a multi-service [vercel.json](vercel.json) configuration that deploys:
- `api` from `apps/api` (NestJS)
- `web` from `apps/web` (Next.js) with `/api/(.*)` routed to `api`

Recommended Vercel settings:
- **Node.js Version:** `24.x`
- **API Environment Variables:** `DATABASE_PROVIDER=postgresql`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (different from access secret), `TOKEN_ENCRYPTION_KEY`, `ADMIN_REGISTRATION_PASSCODE`, and either `MAIL_TRANSPORT=mock` or valid SMTP settings (`SMTP_HOST`, `MAIL_FROM`, etc.).
- If you encounter `ERR_REQUIRE_ESM` on Vercel when loading `@nestjs/common`, set:
  - `VERCEL_USE_BYTECODE_CACHING=0`
  - `NODE_OPTIONS=--experimental-require-module`
