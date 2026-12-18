#!/usr/bin/env node
/**
 * Full-stack E2E verification against the built API and Next.js web server.
 *
 * Boots:
 *   1. Disposable SQLite database migrated via Prisma + bootstrapped Admin
 *   2. Built NestJS API (`apps/api/dist/main.js`)
 *   3. Built Next.js server (`next start`) proxying `/api/v1/*` at runtime via `API_PROXY_TARGET`
 *
 * Exercises SSR, cookie/CSRF forwarding through the Next.js proxy, user
 * creation/activation, resend activation, request -> approve -> PDF slip ->
 * QR verify -> single-use check-in -> complete -> logout revocation.
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = join(root, 'apps', 'api');
const webDir = join(root, 'apps', 'web');
const require = createRequire(import.meta.url);

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForOk(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* starting */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }
  capture(res) {
    const list =
      typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const raw of list) {
      const pair = raw.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (!value) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }
  header() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }
  csrf() {
    return this.cookies.get('medipass_csrf') ?? '';
  }
}

async function apiReq(baseUrl, jar, path, opts = {}) {
  const method = opts.method ?? 'GET';
  const headers = {};
  const cookieHeader = jar?.header();
  if (cookieHeader) headers.cookie = cookieHeader;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET' && jar?.csrf()) headers['x-csrf-token'] = jar.csrf();

  const res = await fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  jar?.capture(res);
  return res;
}

async function main() {
  if (!existsSync(join(apiDir, 'dist', 'main.js'))) {
    throw new Error('apps/api/dist/main.js not found. Build apps/api before running E2E.');
  }
  if (!existsSync(join(webDir, '.next', 'BUILD_ID'))) {
    throw new Error('apps/web/.next not found. Build apps/web before running E2E.');
  }

  const dbPath = join(apiDir, 'prisma', 'db', 'sqlite', 'e2e.db');
  for (const f of [dbPath, `${dbPath}-journal`, `${dbPath}-wal`, `${dbPath}-shm`]) {
    if (existsSync(f)) rmSync(f);
  }

  const dbUrl = `file:${dbPath}`;
  const env = {
    ...process.env,
    NODE_ENV: 'development',
    DATABASE_PROVIDER: 'sqlite',
    DATABASE_URL: dbUrl,
    JWT_ACCESS_SECRET: 'e2e-access-secret-value-at-least-32-chars',
    JWT_REFRESH_SECRET: 'e2e-refresh-secret-value-at-least-32-chars',
    TOKEN_ENCRYPTION_KEY: 'e2e-token-encryption-key-value-32-chars',
    ADMIN_REGISTRATION_PASSCODE: 'Mp8Kx4Rz9Tq2',
    MAIL_TRANSPORT: 'mock',
    MAIL_FROM: 'medipass@e2e.local',
    RATE_LIMIT_AUTH: '1000',
    RATE_LIMIT_DEFAULT: '1000',
    RATE_LIMIT_VERIFY: '1000',
  };

  const prismaCli = require.resolve('prisma/build/index.js');
  const sqliteSchema = join(apiDir, 'prisma', 'db', 'sqlite', 'schema.prisma');
  const migrate = spawnSync(
    process.execPath,
    [prismaCli, 'migrate', 'deploy', '--schema', sqliteSchema],
    { cwd: apiDir, env, stdio: 'inherit' },
  );
  assert.equal(migrate.status, 0, 'Prisma migrate deploy failed');

  const tsxBin = join(dirname(require.resolve('tsx/package.json')), 'dist', 'cli.mjs');
  const bootstrap = spawnSync(
    process.execPath,
    [tsxBin, join(apiDir, 'prisma', 'bootstrap-admin.ts')],
    {
      cwd: apiDir,
      env: {
        ...env,
        BOOTSTRAP_ADMIN_EMAIL: 'admin@e2e.local',
        BOOTSTRAP_ADMIN_PASSWORD: 'E2eAdmin!Pass123',
        BOOTSTRAP_ADMIN_FIRST_NAME: 'E2E',
        BOOTSTRAP_ADMIN_LAST_NAME: 'Admin',
      },
      stdio: 'inherit',
    },
  );
  assert.equal(bootstrap.status, 0, 'Admin bootstrap failed');

  const apiPort = await getFreePort();
  const webPort = await getFreePort();
  const webUrl = `http://127.0.0.1:${webPort}`;

  let apiProc;
  let webProc;
  const apiLogs = [];
  const webLogs = [];

  try {
    apiProc = spawn(process.execPath, [join(apiDir, 'dist', 'main.js')], {
      cwd: apiDir,
      env: {
        ...env,
        PORT: String(apiPort),
        WEB_ORIGIN: webUrl,
        PUBLIC_APP_URL: webUrl,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    apiProc.stdout.on('data', (d) => apiLogs.push(d.toString()));
    apiProc.stderr.on('data', (d) => apiLogs.push(d.toString()));

    const nextBin = join(dirname(require.resolve('next/package.json')), 'dist', 'bin', 'next');
    webProc = spawn(
      process.execPath,
      [nextBin, 'start', '-p', String(webPort), '-H', '127.0.0.1'],
      {
        cwd: webDir,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    webProc.stdout.on('data', (d) => webLogs.push(d.toString()));
    webProc.stderr.on('data', (d) => webLogs.push(d.toString()));

    await waitForOk(`http://127.0.0.1:${apiPort}/api/v1/health`);
    await waitForOk(`${webUrl}/sign-in`);

    // 1. Web page + proxy health check
    const signInPage = await fetch(`${webUrl}/sign-in`);
    assert.equal(signInPage.status, 200);
    assert.ok((await signInPage.text()).includes('MediPass'));

    const signUpPage = await fetch(`${webUrl}/sign-up`);
    assert.equal(signUpPage.status, 200);
    assert.ok((await signUpPage.text()).includes('Create account'));

    const proxyHealth = await fetch(`${webUrl}/api/v1/health`);
    assert.equal(proxyHealth.status, 200);
    assert.equal((await proxyHealth.json()).status, 'ok');

    // 2. Admin signs in through the Next.js proxy and receives all 3 cookies
    const adminJar = new CookieJar();
    const loginRes = await apiReq(webUrl, adminJar, '/auth/login', {
      method: 'POST',
      body: { email: 'admin@e2e.local', password: 'E2eAdmin!Pass123' },
    });
    assert.equal(loginRes.status, 200);
    assert.ok(adminJar.cookies.has('medipass_at'), 'Missing access cookie via proxy');
    assert.ok(adminJar.cookies.has('medipass_rt'), 'Missing refresh cookie via proxy');
    assert.ok(adminJar.cookies.has('medipass_csrf'), 'Missing CSRF cookie via proxy');

    // 3. Admin creates requester, approver, clinic, and tests resend-activation
    const createUser = async (payload) => {
      const r = await apiReq(webUrl, adminJar, '/admin/users', { method: 'POST', body: payload });
      assert.equal(r.status, 201);
      return r.json();
    };
    const reqCreated = await createUser({
      firstName: 'Req',
      lastName: 'One',
      email: 'req@e2e.local',
      role: 'REQUESTER',
      category: 'STUDENT',
    });
    const appCreated = await createUser({
      firstName: 'App',
      lastName: 'One',
      email: 'app@e2e.local',
      role: 'APPROVER',
      category: 'EMPLOYEE',
    });
    const cliCreated = await createUser({
      firstName: 'Cli',
      lastName: 'One',
      email: 'cli@e2e.local',
      role: 'CLINIC',
      category: 'EMPLOYEE',
    });

    const resent = await apiReq(
      webUrl,
      adminJar,
      `/admin/users/${reqCreated.user.id}/resend-activation`,
      { method: 'POST' },
    );
    assert.equal(resent.status, 201);
    const reqActivation = (await resent.json()).activationUrl;

    for (const url of [reqActivation, appCreated.activationUrl, cliCreated.activationUrl]) {
      const token = new URL(url).searchParams.get('token');
      const act = await apiReq(webUrl, null, '/auth/reset-password', {
        method: 'POST',
        body: { token, password: 'Member!Pass123' },
      });
      assert.equal(act.status, 200);
    }

    // 4. Requester logs in and submits request
    const reqJar = new CookieJar();
    assert.equal(
      (
        await apiReq(webUrl, reqJar, '/auth/login', {
          method: 'POST',
          body: { email: 'req@e2e.local', password: 'Member!Pass123' },
        })
      ).status,
      200,
    );
    const createdReqRes = await apiReq(webUrl, reqJar, '/requests', {
      method: 'POST',
      body: { purpose: 'Full-stack E2E proxy verification visit' },
    });
    assert.equal(createdReqRes.status, 201);
    const createdReq = await createdReqRes.json();

    // 5. Approver approves
    const appJar = new CookieJar();
    assert.equal(
      (
        await apiReq(webUrl, appJar, '/auth/login', {
          method: 'POST',
          body: { email: 'app@e2e.local', password: 'Member!Pass123' },
        })
      ).status,
      200,
    );
    const approveRes = await apiReq(webUrl, appJar, `/approvals/${createdReq.id}/approve`, {
      method: 'POST',
      body: { note: 'Approved in E2E' },
    });
    assert.equal(approveRes.status, 201);

    // 6. Requester fetches slip & PDF via proxy
    const slipRes = await apiReq(webUrl, reqJar, `/requests/${createdReq.id}/authorization`);
    assert.equal(slipRes.status, 200);
    const slip = await slipRes.json();
    assert.ok(slip.qrPayload.startsWith(`${webUrl}/v/`));

    const pdfRes = await apiReq(webUrl, reqJar, `/requests/${createdReq.id}/authorization/pdf`);
    assert.equal(pdfRes.status, 200);
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBytes.subarray(0, 5).toString('ascii'), '%PDF-');

    // 7. Clinic verifies, checks in once, second check-in fails, completes visit
    const cliJar = new CookieJar();
    assert.equal(
      (
        await apiReq(webUrl, cliJar, '/auth/login', {
          method: 'POST',
          body: { email: 'cli@e2e.local', password: 'Member!Pass123' },
        })
      ).status,
      200,
    );
    const verifyRes = await apiReq(webUrl, cliJar, '/verification/verify', {
      method: 'POST',
      body: { code: slip.qrPayload },
    });
    assert.equal(verifyRes.status, 201);
    assert.equal((await verifyRes.json()).outcome, 'VALID');

    const checkInRes = await apiReq(webUrl, cliJar, '/clinic/check-in', {
      method: 'POST',
      body: { code: slip.qrPayload },
    });
    assert.equal(checkInRes.status, 200);
    const { authorizationId } = await checkInRes.json();

    const replayRes = await apiReq(webUrl, cliJar, '/clinic/check-in', {
      method: 'POST',
      body: { code: slip.qrPayload },
    });
    assert.equal(replayRes.status, 400);

    const completeRes = await apiReq(webUrl, cliJar, `/clinic/visits/${authorizationId}/complete`, {
      method: 'POST',
    });
    assert.equal(completeRes.status, 200);

    // 8. Admin self-registration via hardcoded passcode (invalid rejected, valid succeeds)
    const badAdminReg = await apiReq(webUrl, null, '/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Bad',
        lastName: 'Admin',
        email: 'badadmin@e2e.local',
        password: 'Member!Pass123',
        adminPasscode: 'BadCode12345',
      },
    });
    assert.equal(badAdminReg.status, 403);

    const selfAdminJar = new CookieJar();
    const goodAdminReg = await apiReq(webUrl, selfAdminJar, '/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Self',
        lastName: 'Admin',
        email: 'selfadmin@e2e.local',
        category: 'EMPLOYEE',
        password: 'Member!Pass123',
        adminPasscode: 'Mp8Kx4Rz9Tq2',
      },
    });
    assert.equal(goodAdminReg.status, 201);
    const selfAdminBody = await goodAdminReg.json();
    assert.equal(selfAdminBody.status, 'ACTIVE');
    assert.equal(selfAdminBody.user.role, 'ADMIN');

    // 9. Self-registration -> Awaiting approval -> Admin allowlist approval -> Login
    const selfRegRes = await apiReq(webUrl, null, '/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Self',
        lastName: 'Member',
        email: 'self@e2e.local',
        category: 'STUDENT',
        password: 'Member!Pass123',
      },
    });
    assert.equal(selfRegRes.status, 201);
    assert.equal((await selfRegRes.json()).status, 'PENDING_APPROVAL');

    const blockedRes = await apiReq(webUrl, null, '/auth/login', {
      method: 'POST',
      body: { email: 'self@e2e.local', password: 'Member!Pass123' },
    });
    assert.equal(blockedRes.status, 401);

    const allowRes = await apiReq(webUrl, adminJar, '/admin/allowlist', {
      method: 'POST',
      body: { emails: ['self@e2e.local'], role: 'REQUESTER', category: 'STUDENT' },
    });
    assert.equal(allowRes.status, 201);
    assert.deepEqual((await allowRes.json()).approvedPending, ['self@e2e.local']);

    const selfJar = new CookieJar();
    const selfLoginRes = await apiReq(webUrl, selfJar, '/auth/login', {
      method: 'POST',
      body: { email: 'self@e2e.local', password: 'Member!Pass123' },
    });
    assert.equal(selfLoginRes.status, 200);

    // 9. Logout revokes session server-side
    const oldAccessHeader = adminJar.header();
    const logoutRes = await apiReq(webUrl, adminJar, '/auth/logout', { method: 'POST' });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await fetch(`${webUrl}/api/v1/auth/me`, {
      headers: { cookie: oldAccessHeader },
    });
    assert.equal(afterLogout.status, 401);

    console.log('FULL-STACK E2E PASSED');
  } catch (err) {
    console.error('API logs:\n' + apiLogs.join(''));
    console.error('Web logs:\n' + webLogs.join(''));
    throw err;
  } finally {
    apiProc?.kill();
    webProc?.kill();
    await new Promise((r) => setTimeout(r, 300));
    for (const f of [dbPath, `${dbPath}-journal`, `${dbPath}-wal`, `${dbPath}-shm`]) {
      if (existsSync(f)) rmSync(f, { force: true });
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
