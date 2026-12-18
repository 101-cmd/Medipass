# MediPass Production Deployment Guide

MediPass consists of two Node.js services plus a PostgreSQL database:

- **`apps/api`**: NestJS API (`/api/v1/*`) + Prisma + scheduled expiry worker (`ExpiryService`).
- **`apps/web`**: Next.js frontend with a same-origin runtime proxy at `/api/v1/[...path]` forwarding to `API_PROXY_TARGET`.
- **PostgreSQL**: Primary database (`DATABASE_PROVIDER=postgresql`, e.g., Supabase or self-hosted Postgres 16).

---

## 1. Required Environment Variables

### API (`apps/api`)
Generate distinct 32-byte secrets with `openssl rand -hex 32`:

- `NODE_ENV=production`
- `PORT=4000`
- `DATABASE_PROVIDER=postgresql`
- `DATABASE_URL` — Pooled or primary PostgreSQL URL (`?pgbouncer=true&connection_limit=1` when using Supabase transaction pooler)
- `DIRECT_URL` — Direct PostgreSQL URL used by `prisma migrate deploy`
- `JWT_ACCESS_SECRET` — 32+ byte random secret
- `JWT_REFRESH_SECRET` — Distinct 32+ byte random secret
- `TOKEN_ENCRYPTION_KEY` — Distinct 32+ byte random secret (AES-256-GCM key for QR slip tokens; required in production)
- `WEB_ORIGIN` — Public HTTPS origin of the web app (e.g., `https://medipass.example.org`)
- `PUBLIC_APP_URL` — Same public HTTPS origin, used in QR verification URLs and activation/reset emails
- `MAIL_TRANSPORT=nodemailer` (defaults to `nodemailer` in production; also accepts `smtp`)
- `MAIL_FROM` — Sender address (e.g., `MediPass <noreply@example.org>`)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` (Nodemailer SMTP settings)

Optional:
- `ADMIN_REGISTRATION_PASSCODE` — 12-character passcode enabling Administrator self-registration on `/sign-up` (if unset, admin self-registration is disabled)
- `ENABLE_SWAGGER=false` (Swagger at `/api/docs` is disabled by default when `NODE_ENV=production`)
- `ACCESS_TOKEN_TTL=900`, `REFRESH_TOKEN_TTL=604800`
- `RATE_LIMIT_DEFAULT=200`, `RATE_LIMIT_AUTH=10`, `RATE_LIMIT_VERIFY=30`

### Web (`apps/web`)
- `NODE_ENV=production`
- `API_PROXY_TARGET` — Internal/private URL of the NestJS API (e.g., `http://api:4000`). Resolved at runtime by `/api/v1/[...path]`.

---

## 2. Database Migration & Admin Bootstrap

Before starting the API for the first time (or as a pre-deploy release step):

```bash
DATABASE_PROVIDER=postgresql npm run migrate:deploy -w apps/api
```

Create the initial System Administrator account (run once):

```bash
NODE_ENV=production \
DATABASE_PROVIDER=postgresql \
BOOTSTRAP_ADMIN_EMAIL=admin@example.org \
BOOTSTRAP_ADMIN_PASSWORD='UseAStrong12+CharPassword' \
BOOTSTRAP_ADMIN_FIRST_NAME=System \
BOOTSTRAP_ADMIN_LAST_NAME=Admin \
npm run bootstrap:admin -w apps/api
```

---

## 3. Deploying with Docker Compose

1. Put your production environment variables in a root `.env` file (not committed to git).
2. Build and start the stack:

```bash
docker compose up -d --build
```

3. Run the one-time admin bootstrap inside the running `api` container:

```bash
docker compose exec \
  -e BOOTSTRAP_ADMIN_EMAIL=admin@example.org \
  -e BOOTSTRAP_ADMIN_PASSWORD='UseAStrong12+CharPassword' \
  -e BOOTSTRAP_ADMIN_FIRST_NAME=System \
  -e BOOTSTRAP_ADMIN_LAST_NAME=Admin \
  api npm run bootstrap:admin
```

4. Place an HTTPS reverse proxy (Nginx, Caddy, Cloudflare, or a cloud load balancer) in front of `web` (`:3000`). **HTTPS is required** in production because session and CSRF cookies are issued with `Secure`.

---

## 4. Operational Notes

- **Health Check:** `GET /api/v1/health` returns `200` when the database is reachable and `503` when the database is down.
- **Single vs. Multi-Replica Scaling:** `ExpiryService` uses atomic conditional updates so expired authorizations are not double-notified across replicas, while `@nestjs/throttler` uses in-memory counters per API instance.
