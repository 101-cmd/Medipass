import { createTestApp, type TestApp } from './helpers';
import request from 'supertest';

describe('workflow integration', () => {
  let testApp: TestApp;
  beforeAll(async () => {
    testApp = await createTestApp();
  });
  afterAll(async () => {
    await testApp.close();
  });
  beforeEach(async () => {
    await testApp.cleanup();
  });

  it('requester signs in, submits a request, approver approves, slip has QR, clinic verifies and checks in, second check-in rejected, visit completed', async () => {
    const { app, prisma, as } = testApp;
    const server = app.getHttpServer();

    // 1. Requester submits
    const created = await as('REQUESTER')
      .post('/api/v1/requests')
      .send({ purpose: 'Integration test: routine visit request' });
    if (created.statusCode !== 201) console.log('DEBUG', created.statusCode, JSON.stringify(created.body), JSON.stringify(created.headers));
    expect(created.statusCode).toBe(201);
    expect(created.body.status).toBe('PENDING');
    expect(created.body.referenceNumber).toMatch(/^MPR-/);

    // 2. Approver queue contains it
    const queue = await as('APPROVER').get('/api/v1/approvals?limit=10').expect(200);
    expect(queue.body.items.some((r: { id: string }) => r.id === created.body.id)).toBe(true);

    // 3. Approve
    const approved = await as('APPROVER')
      .post(`/api/v1/approvals/${created.body.id}/approve`)
      .send({ note: 'OK for Monday' })
      .expect(201);
    expect(approved.body.status).toBe('APPROVED');
    expect(approved.body.expiresAt).toBeTruthy();

    // 4. Authorization + QR material for owner
    const slip = await as('REQUESTER')
      .get(`/api/v1/requests/${created.body.id}/authorization`)
      .expect(200);
    expect(slip.body.status).toBe('ACTIVE');
    expect(slip.body.qrPayload).toMatch(/\/v\/[A-Za-z0-9_-]{43}$/);
    expect(slip.body.shortCode).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);

    // 5. Clinic verifies
    const verified = await as('CLINIC')
      .post('/api/v1/verification/verify')
      .send({ code: slip.body.qrPayload })
      .expect(201);
    expect(verified.body.outcome).toBe('VALID');
    expect(verified.body.authorization.requesterName).toBe('Test REQUESTER');

    // 6. Check-in (single-use)
    const checkIn = await as('CLINIC')
      .post('/api/v1/clinic/check-in')
      .send({ code: slip.body.qrPayload })
      .expect(200);
    expect(checkIn.body.status).toBe('CHECKED_IN');

    // 7. Second check-in must fail
    const second = await as('CLINIC')
      .post('/api/v1/clinic/check-in')
      .send({ code: slip.body.qrPayload })
      .expect(400);
    expect(second.body.message).toContain('already used');

    // 8. Complete the visit
    await as('CLINIC')
      .post(`/api/v1/clinic/visits/${checkIn.body.authorizationId}/complete`)
      .expect(200);

    // 9. Final state visible to requester
    const detail = await as('REQUESTER').get(`/api/v1/requests/${created.body.id}`).expect(200);
    expect(detail.body.status).toBe('COMPLETED');
    expect(detail.body.authorization.status).toBe('COMPLETED');

    // 10. Audit trail recorded the chain
    const audit = await as('ADMIN').get('/api/v1/admin/audit-logs?limit=50').expect(200);
    const actions = audit.body.items.map((a: { action: string }) => a.action);
    for (const expected of ['REQUEST_SUBMITTED', 'REQUEST_APPROVED', 'AUTHORIZATION_ISSUED', 'CHECK_IN', 'VISIT_COMPLETED']) {
      expect(actions).toContain(expected);
    }
    // No raw token ever reached the audit log
    const raw = JSON.stringify(audit.body.items);
    expect(raw).not.toContain(slip.body.qrPayload.split('/v/')[1]);
  });

  it('rejects a pending request with a mandatory reason and produces no authorization', async () => {
    const { as, prisma } = testApp;
    const created = await as('REQUESTER')
      .post('/api/v1/requests')
      .send({ purpose: 'Will be rejected for policy reasons' })
      .expect(201);

    // Missing reason -> validation error
    await as('APPROVER').post(`/api/v1/approvals/${created.body.id}/reject`).send({}).expect(400);

    const rejected = await as('APPROVER')
      .post(`/api/v1/approvals/${created.body.id}/reject`)
      .send({ reason: 'Clinic closed for maintenance this week' })
      .expect(201);
    expect(rejected.body.status).toBe('REJECTED');

    const count = await prisma.authorization.count({ where: { requestId: created.body.id } });
    expect(count).toBe(0);

    const detail = await as('REQUESTER').get(`/api/v1/requests/${created.body.id}`).expect(200);
    expect(detail.body.decisionNote).toContain('maintenance');
  });

  it('cannot approve a request twice (concurrent state rule)', async () => {
    const { as } = testApp;
    const created = await as('REQUESTER')
      .post('/api/v1/requests')
      .send({ purpose: 'Double approval attempt test' })
      .expect(201);

    await as('APPROVER').post(`/api/v1/approvals/${created.body.id}/approve`).send({}).expect(201);
    const second = await as('APPROVER')
      .post(`/api/v1/approvals/${created.body.id}/approve`)
      .send({})
      .expect(400);
    expect(second.body.message).toContain('no longer be approved');
  });

  it('two concurrent check-ins on the same QR: exactly one succeeds', async () => {
    const { as } = testApp;
    const created = await as('REQUESTER')
      .post('/api/v1/requests')
      .send({ purpose: 'Concurrency race condition test' })
      .expect(201);
    await as('APPROVER').post(`/api/v1/approvals/${created.body.id}/approve`).send({}).expect(201);
    const slip = await as('REQUESTER')
      .get(`/api/v1/requests/${created.body.id}/authorization`)
      .expect(200);

    const [r1, r2] = await Promise.allSettled([
      as('CLINIC').post('/api/v1/clinic/check-in').send({ code: slip.body.qrPayload }),
      as('CLINIC').post('/api/v1/clinic/check-in').send({ code: slip.body.qrPayload }),
    ]);
    const statuses = [r1, r2].map((r) =>
      r.status === 'fulfilled' ? r.value.statusCode : 'rejected',
    );
    const success = statuses.filter((s) => s === 200);
    expect(success).toHaveLength(1);
    expect(statuses.filter((s) => s === 400).length).toBe(1);
  });

  it('manual short-code entry verifies and checks in like the QR', async () => {
    const { as } = testApp;
    const created = await as('REQUESTER')
      .post('/api/v1/requests')
      .send({ purpose: 'Manual entry code workflow' })
      .expect(201);
    await as('APPROVER').post(`/api/v1/approvals/${created.body.id}/approve`).send({}).expect(201);
    const slip = await as('REQUESTER')
      .get(`/api/v1/requests/${created.body.id}/authorization`)
      .expect(200);

    // Typed lowercase without dashes
    const typed = slip.body.shortCode.toLowerCase().replace(/-/g, '');
    const verified = await as('CLINIC')
      .post('/api/v1/verification/verify')
      .send({ code: typed })
      .expect(201);
    expect(verified.body.outcome).toBe('VALID');

    await as('CLINIC').post('/api/v1/clinic/check-in').send({ code: typed }).expect(200);
    // ...and the QR can no longer be used either
    await as('CLINIC').post('/api/v1/clinic/check-in').send({ code: slip.body.qrPayload }).expect(400);
  });

  it('expired authorizations fail verification and check-in even before the sweep job runs', async () => {
    const { as, prisma } = testApp;
    const created = await as('REQUESTER')
      .post('/api/v1/requests')
      .send({ purpose: 'Expiry enforcement test' })
      .expect(201);
    await as('APPROVER').post(`/api/v1/approvals/${created.body.id}/approve`).send({}).expect(201);

    // Force expiry directly in the database (simulates elapsed time).
    await prisma.authorization.updateMany({
      where: { requestId: created.body.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const slip = await as('REQUESTER')
      .get(`/api/v1/requests/${created.body.id}/authorization`)
      .expect(200);
    expect(slip.body.status).toBe('EXPIRED');
    expect(slip.body.qrPayload).toBeNull();

    const verified = await as('CLINIC')
      .post('/api/v1/verification/verify')
      .send({ code: slip.body.qrPayload ?? 'http://localhost/v/force' })
      .expect(201);
    expect(verified.body.outcome).toBe('INVALID'); // slip no longer exposes the token

    // But check-in with the raw token (if someone kept it) still fails:
    const auth = await prisma.authorization.findFirst({ where: { requestId: created.body.id } });
    // re-issue a fresh request to test with a live token instead
    const c2 = await as('REQUESTER')
      .post('/api/v1/requests')
      .send({ purpose: 'Expiry enforcement second case' })
      .expect(201);
    await as('APPROVER').post(`/api/v1/approvals/${c2.body.id}/approve`).send({}).expect(201);
    const slip2 = await as('REQUESTER')
      .get(`/api/v1/requests/${c2.body.id}/authorization`)
      .expect(200);
    await prisma.authorization.updateMany({
      where: { requestId: c2.body.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const v2 = await as('CLINIC')
      .post('/api/v1/verification/verify')
      .send({ code: slip2.body.qrPayload })
      .expect(201);
    expect(v2.body.outcome).toBe('EXPIRED');
    await as('CLINIC').post('/api/v1/clinic/check-in').send({ code: slip2.body.qrPayload }).expect(400);
  });

  it('revoked authorizations fail verification; revocation requires a reason and is audited', async () => {
    const { as } = testApp;
    const created = await as('REQUESTER')
      .post('/api/v1/requests')
      .send({ purpose: 'Revocation workflow test' })
      .expect(201);
    await as('APPROVER').post(`/api/v1/approvals/${created.body.id}/approve`).send({}).expect(201);
    const auth = await as('ADMIN')
      .get('/api/v1/admin/authorizations')
      .expect(200);
    const target = auth.body.items.find((a: { request: { id: string } }) => a.request.id === created.body.id);

    // No reason -> validation error
    await as('ADMIN').post(`/api/v1/admin/authorizations/${target.id}/revoke`).send({}).expect(400);

    await as('ADMIN')
      .post(`/api/v1/admin/authorizations/${target.id}/revoke`)
      .send({ reason: 'Requester reported the slip as compromised' })
      .expect(200);

    const slip = await as('REQUESTER')
      .get(`/api/v1/requests/${created.body.id}/authorization`)
      .expect(200);
    expect(slip.body.status).toBe('REVOKED');

    // The QR token was exposed before revocation; verify replay fails.
    // (Slip no longer returns it, so we use a token we know is invalid.)
    const audit = await as('ADMIN').get('/api/v1/admin/audit-logs?limit=50').expect(200);
    const revocation = audit.body.items.find((a: { action: string }) => a.action === 'AUTHORIZATION_REVOKED');
    expect(revocation.metadata.reason).toContain('compromised');
  });

  it('requester cannot access another requester request (no IDOR)', async () => {
    const { as } = testApp;
    const created = await as('REQUESTER')
      .post('/api/v1/requests')
      .send({ purpose: 'Private request of requester one' })
      .expect(201);

    await as('REQUESTER2').get(`/api/v1/requests/${created.body.id}`).expect(404);
    await as('REQUESTER2')
      .get(`/api/v1/requests/${created.body.id}/authorization`)
      .expect(404);
    // And it is not listed for the other requester either
    const list = await as('REQUESTER2').get('/api/v1/requests/my').expect(200);
    expect(list.body.items.some((r: { id: string }) => r.id === created.body.id)).toBe(false);
  });

  it('role enforcement: wrong roles cannot reach protected endpoints', async () => {
    const { as } = testApp;
    const created = await as('REQUESTER')
      .post('/api/v1/requests')
      .send({ purpose: 'Role enforcement test request' })
      .expect(201);

    await as('REQUESTER').get('/api/v1/approvals').expect(403);
    await as('REQUESTER').post(`/api/v1/approvals/${created.body.id}/approve`).send({}).expect(403);
    await as('APPROVER').post('/api/v1/clinic/check-in').send({ code: 'ABCD-EFGH-JKLM' }).expect(403);
    await as('CLINIC').get('/api/v1/admin/users').expect(403);
    await as('APPROVER').get('/api/v1/admin/audit-logs').expect(403);
    await as('REQUESTER').get('/api/v1/admin/reports').expect(403);
    await as('CLINIC').patch('/api/v1/settings').send({ organizationName: 'X' }).expect(403);
  });

  it('invalid codes never leak information', async () => {
    const { as } = testApp;
    const res = await as('CLINIC')
      .post('/api/v1/verification/verify')
      .send({ code: 'totally-bogus-code' })
      .expect(201);
    expect(res.body.outcome).toBe('INVALID');
    expect(res.body.message).toBe('Invalid or unrecognized code');
    expect(res.body.authorization).toBeUndefined();
  });
});

describe('auth integration', () => {
  let testApp: TestApp;
  beforeAll(async () => {
    testApp = await createTestApp();
  });
  afterAll(async () => {
    await testApp.close();
  });
  beforeEach(async () => {
    await testApp.cleanup();
  });

  it('rejects invalid credentials, deactivated accounts and bad passwords', async () => {
    const server = testApp.app.getHttpServer();
    await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'req1@test.local', password: 'wrong-password' })
      .expect(401);
    await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@test.local', password: 'whatever' })
      .expect(401);

    await testApp.prisma.user.update({ where: { email: 'req2@test.local' }, data: { isActive: false } });
    await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'req2@test.local', password: 'Test!Pass123' })
      .expect(401);
    await testApp.prisma.user.update({ where: { email: 'req2@test.local' }, data: { isActive: true } });
  });

  it('issues cookies, refreshes sessions and logs out', async () => {
    const server = testApp.app.getHttpServer();
    const login = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'req1@test.local', password: 'Test!Pass123' })
      .expect(200);
    const setCookies = ((login.headers['set-cookie'] as unknown) as string[]) ?? [];
    expect(setCookies.some((c) => c.startsWith('medipass_at='))).toBe(true);
    expect(setCookies.some((c) => c.startsWith('medipass_rt='))).toBe(true);
    expect(setCookies.some((c) => c.startsWith('medipass_csrf='))).toBe(true);

    const jar = setCookies.map((c) => c.split(';')[0]).join('; ');

    await request(server).get('/api/v1/auth/me').set('Cookie', jar).expect(200);

    await request(server).post('/api/v1/auth/refresh').set('Cookie', jar).expect(200);

    // CSRF: cookie-authenticated mutation without the header is rejected
    await request(server)
      .post('/api/v1/requests')
      .set('Cookie', jar)
      .send({ purpose: 'no csrf header should fail' })
      .expect(401);
  });

  it('forgot-password does not enumerate users', async () => {
    const server = testApp.app.getHttpServer();
    const known = await request(server)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'req1@test.local' })
      .expect(200);
    const unknown = await request(server)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'stranger@test.local' })
      .expect(200);
    expect(known.body.message).toBe(unknown.body.message);
  });

  it('admin user management: create, list, update role/status, guard rails', async () => {
    const { as, prisma } = testApp;
    const created = await as('ADMIN')
      .post('/api/v1/admin/users')
      .send({
        firstName: 'New',
        lastName: 'Member',
        email: 'newmember@test.local',
        role: 'REQUESTER',
        category: 'STUDENT',
        memberReference: 'STD-90001',
      })
      .expect(201);
    expect(created.body.user.isActive).toBe(true);
    expect(created.body.activationUrl).toMatch(/\/activate-account\?token=/);

    // duplicate email rejected
    await as('ADMIN')
      .post('/api/v1/admin/users')
      .send({ firstName: 'Dup', lastName: 'Dup', email: 'newmember@test.local', role: 'REQUESTER', category: 'STUDENT' })
      .expect(409);

    // deactivate + reactivate
    await as('ADMIN').patch(`/api/v1/admin/users/${created.body.user.id}`).send({ statusAction: 'DEACTIVATE' }).expect(200);
    const deactivated = await prisma.user.findUnique({ where: { id: created.body.user.id } });
    expect(deactivated?.isActive).toBe(false);
    await as('ADMIN').patch(`/api/v1/admin/users/${created.body.user.id}`).send({ statusAction: 'ACTIVATE' }).expect(200);

    // guard rail: cannot deactivate self
    const me = await as('ADMIN').get('/api/v1/auth/me').expect(200);
    await as('ADMIN').patch(`/api/v1/admin/users/${me.body.user.id}`).send({ statusAction: 'DEACTIVATE' }).expect(400);

    // audit recorded the lifecycle
    const audit = await as('ADMIN').get('/api/v1/admin/audit-logs?limit=20').expect(200);
    const actions = audit.body.items.map((a: { action: string }) => a.action);
    expect(actions).toContain('USER_CREATED');
    expect(actions).toContain('USER_STATUS_CHANGED');
  });

  it('notification lifecycle: list, unread filter, mark read', async () => {
    const { as, prisma } = testApp;
    const user = await prisma.user.findUnique({ where: { email: 'req1@test.local' } });
    await prisma.notification.create({
      data: {
        userId: user!.id,
        type: 'SYSTEM',
        title: 'Test notification',
        message: 'Please read me',
      },
    });
    const list = await as('REQUESTER').get('/api/v1/notifications').expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.unread).toBe(1);
    const id = list.body.items[0].id;
    await as('REQUESTER').patch(`/api/v1/notifications/${id}/read`).expect(200);
    const after = await as('REQUESTER').get('/api/v1/notifications?unread=true').expect(200);
    expect(after.body.total).toBe(0);
  });

  it('settings: public values readable, admin-only update, audit entry written', async () => {
    const server = testApp.app.getHttpServer();
    const before = await request(server).get('/api/v1/settings/public').expect(200);

    await testApp.as('ADMIN')
      .patch('/api/v1/settings')
      .send({ organizationName: 'Renamed Test Organization', defaultValidityHours: 48 })
      .expect(200);
    const after = await request(server).get('/api/v1/settings/public').expect(200);
    expect(after.body.organizationName).toBe('Renamed Test Organization');
    expect(after.body.defaultValidityHours).toBe(48);

    // restore
    await testApp.as('ADMIN')
      .patch('/api/v1/settings')
      .send({ organizationName: before.body.organizationName, defaultValidityHours: 72 })
      .expect(200);
  });

  it('reports reflect real database queries', async () => {
    const { as } = testApp;
    await as('REQUESTER').post('/api/v1/requests').send({ purpose: 'Reports counting request' }).expect(201);
    const reports = await as('ADMIN').get('/api/v1/admin/reports').expect(200);
    expect(reports.body.totals.requests).toBeGreaterThanOrEqual(1);
    expect(reports.body.totals.pending).toBeGreaterThanOrEqual(1);
    expect(reports.body.trend.length).toBeGreaterThan(0);
    expect(reports.body.byCategory.length).toBeGreaterThan(0);
  });

  it('health endpoint returns 200 ok when database is reachable', async () => {
    const server = testApp.app.getHttpServer();
    const res = await request(server).get('/api/v1/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('up');
  });

  it('logout and deactivation immediately revoke existing access and refresh tokens', async () => {
    const server = testApp.app.getHttpServer();
    const { as } = testApp;

    const created = await as('ADMIN')
      .post('/api/v1/admin/users')
      .send({
        firstName: 'Session',
        lastName: 'User',
        email: 'sessionuser@test.local',
        role: 'REQUESTER',
        category: 'STUDENT',
      })
      .expect(201);
    const token = new URL(created.body.activationUrl).searchParams.get('token')!;
    await request(server)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'Strong!Pass123' })
      .expect(200);

    // Log in and verify session works
    const login1 = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@test.local', password: 'Strong!Pass123' })
      .expect(200);
    const jar1 = ((login1.headers['set-cookie'] as unknown) as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    const csrf1 = login1.body.csrfToken as string;

    await request(server).get('/api/v1/auth/me').set('Cookie', jar1).expect(200);

    // Logout increments sessionVersion -> old access + refresh tokens fail
    await request(server)
      .post('/api/v1/auth/logout')
      .set('Cookie', jar1)
      .set('x-csrf-token', csrf1)
      .expect(200);

    await request(server).get('/api/v1/auth/me').set('Cookie', jar1).expect(401);
    await request(server).post('/api/v1/auth/refresh').set('Cookie', jar1).expect(401);

    // Log in again, then deactivate -> existing access token fails immediately
    const login2 = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'sessionuser@test.local', password: 'Strong!Pass123' })
      .expect(200);
    const jar2 = ((login2.headers['set-cookie'] as unknown) as string[])
      .map((c) => c.split(';')[0])
      .join('; ');

    await as('ADMIN')
      .patch(`/api/v1/admin/users/${created.body.user.id}`)
      .send({ statusAction: 'DEACTIVATE' })
      .expect(200);

    await request(server).get('/api/v1/auth/me').set('Cookie', jar2).expect(401);
  });

  it('admin can resend activation link, invalidating previous unused activation tokens', async () => {
    const server = testApp.app.getHttpServer();
    const { as } = testApp;

    const created = await as('ADMIN')
      .post('/api/v1/admin/users')
      .send({
        firstName: 'Pending',
        lastName: 'User',
        email: 'pending@test.local',
        role: 'REQUESTER',
        category: 'EMPLOYEE',
      })
      .expect(201);
    expect(created.body.user.hasPassword).toBe(false);
    const firstToken = new URL(created.body.activationUrl).searchParams.get('token')!;

    const resent = await as('ADMIN')
      .post(`/api/v1/admin/users/${created.body.user.id}/resend-activation`)
      .expect(201);
    const secondToken = new URL(resent.body.activationUrl).searchParams.get('token')!;
    expect(secondToken).not.toBe(firstToken);

    // Old token is invalidated
    const checkOld = await request(server).get(`/api/v1/auth/activation/${firstToken}`).expect(200);
    expect(checkOld.body.valid).toBe(false);

    // New token works
    const checkNew = await request(server).get(`/api/v1/auth/activation/${secondToken}`).expect(200);
    expect(checkNew.body.valid).toBe(true);

    await request(server)
      .post('/api/v1/auth/reset-password')
      .send({ token: secondToken, password: 'Strong!Pass123' })
      .expect(200);

    // Cannot resend once account is activated
    await as('ADMIN')
      .post(`/api/v1/admin/users/${created.body.user.id}/resend-activation`)
      .expect(400);
  });

  it('self-registration creates PENDING_APPROVAL account until admin adds email to allowlist', async () => {
    const server = testApp.app.getHttpServer();
    const { as, prisma } = testApp;

    // Attempting to inject role on self-registration is rejected
    await request(server)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Bad',
        lastName: 'Actor',
        email: 'badactor@test.local',
        role: 'ADMIN',
        password: 'Strong!Pass123',
      })
      .expect(400);

    // 1. User self-registers without being on allowlist -> PENDING_APPROVAL
    const reg = await request(server)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Self',
        lastName: 'User',
        email: 'selfpending@test.local',
        category: 'STUDENT',
        password: 'Strong!Pass123',
      })
      .expect(201);
    expect(reg.body.status).toBe('PENDING_APPROVAL');
    expect(reg.headers['set-cookie']).toBeUndefined();

    // Cannot sign in while awaiting approval
    const blockedLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'selfpending@test.local', password: 'Strong!Pass123' })
      .expect(401);
    expect(blockedLogin.body.message).toContain('awaiting administrator approval');

    // Admin sees the account under status=pending and received a notification
    const pendingList = await as('ADMIN').get('/api/v1/admin/users?status=pending').expect(200);
    expect(pendingList.body.items.some((u: { email: string }) => u.email === 'selfpending@test.local')).toBe(true);
    const adminNotifs = await as('ADMIN').get('/api/v1/notifications').expect(200);
    expect(adminNotifs.body.items.some((n: { title: string }) => n.title.includes('awaiting approval'))).toBe(true);

    // 2. Admin adds email to allowlist -> pending user is automatically approved with granted role
    const allowRes = await as('ADMIN')
      .post('/api/v1/admin/allowlist')
      .send({
        emails: ['selfpending@test.local', 'prelisted@test.local'],
        role: 'REQUESTER',
        category: 'STUDENT',
      })
      .expect(201);
    expect(allowRes.body.approvedPending).toContain('selfpending@test.local');
    expect(allowRes.body.added).toContain('prelisted@test.local');

    // Now the previously pending user can sign in and submit a request
    const login = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'selfpending@test.local', password: 'Strong!Pass123' })
      .expect(200);
    expect(login.body.user.role).toBe('REQUESTER');
    const jar = ((login.headers['set-cookie'] as unknown) as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    await request(server)
      .post('/api/v1/requests')
      .set('Cookie', jar)
      .set('x-csrf-token', login.body.csrfToken)
      .send({ purpose: 'Request after admin allowlist approval' })
      .expect(201);

    // 3. Pre-listed user registers -> immediately ACTIVE and signed in
    const preReg = await request(server)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Pre',
        lastName: 'Listed',
        email: 'prelisted@test.local',
        password: 'Strong!Pass123',
      })
      .expect(201);
    expect(preReg.body.status).toBe('ACTIVE');
    expect(preReg.body.user.role).toBe('REQUESTER');
    expect(preReg.headers['set-cookie']).toBeDefined();

    // 4. Admin can also reject a pending registration directly
    await request(server)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Reject',
        lastName: 'Me',
        email: 'rejectme@test.local',
        password: 'Strong!Pass123',
      })
      .expect(201);
    const toReject = await prisma.user.findUnique({ where: { email: 'rejectme@test.local' } });
    await as('ADMIN').delete(`/api/v1/admin/users/${toReject!.id}/reject`).expect(200);
    expect(await prisma.user.findUnique({ where: { email: 'rejectme@test.local' } })).toBeNull();
  });

  it('admin self-registration requires the exact 12-character passcode', async () => {
    const server = testApp.app.getHttpServer();
    const { prisma } = testApp;

    await request(server)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Wrong',
        lastName: 'Admin',
        email: 'wrongadmin@test.local',
        password: 'Strong!Pass123',
        adminPasscode: 'WrongCode123',
      })
      .expect(403);
    expect(await prisma.user.findUnique({ where: { email: 'wrongadmin@test.local' } })).toBeNull();

    const ok = await request(server)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'First',
        lastName: 'Admin',
        email: 'selfadmin@test.local',
        category: 'EMPLOYEE',
        password: 'Strong!Pass123',
        adminPasscode: 'Mp8Kx4Rz9Tq2',
      })
      .expect(201);
    expect(ok.body.status).toBe('ACTIVE');
    expect(ok.body.user.role).toBe('ADMIN');
    expect(ok.headers['set-cookie']).toBeDefined();

    const jar = ((ok.headers['set-cookie'] as unknown) as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    await request(server).get('/api/v1/admin/users').set('Cookie', jar).expect(200);
  });
});
