/**
 * Shared test helpers: builds the Nest application against a disposable
 * SQLite database, provides authenticated supertest agents per role and
 * database cleanup utilities.
 */
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';

export const TEST_PASSWORD = 'Test!Pass123';

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  /** Authenticated supertest agent with cookies + csrf wired automatically. */
  as: (role: string) => request.SuperTest<request.Test>;
  jar: (role: string) => string[];
  csrf: (role: string) => string;
  cleanup: () => Promise<void>;
  close: () => Promise<void>;
  users: {
    requester: { id: string; email: string };
    requester2: { id: string; email: string };
    approver: { id: string; email: string };
    clinic: { id: string; email: string };
    admin: { id: string; email: string };
  };
}

export async function createTestApp(): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api/v1');
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
  await app.init();

  const prisma = app.get(PrismaService);

  // Full reset: this test app owns the database from this point on.
  await prisma.notification.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.authorization.deleteMany();
  await prisma.passwordReset.deleteMany();
  await prisma.clinicAccessRequest.deleteMany();
  await prisma.allowedEmail.deleteMany();
  await prisma.user.deleteMany();
  await prisma.systemSetting.deleteMany();

  const cookies = new Map<string, string[]>();
  const csrfTokens = new Map<string, string>();

  const seedRole = async (
    email: string,
    role: 'REQUESTER' | 'APPROVER' | 'CLINIC' | 'ADMIN',
    category = 'STUDENT',
  ) => {
    const hash = await argon2.hash(TEST_PASSWORD, { type: argon2.argon2id });
    await prisma.user.deleteMany({ where: { email } }).catch(() => undefined);
    return prisma.user.create({
      data: {
        email,
        firstName: 'Test',
        lastName: role,
        passwordHash: hash,
        role,
        category: category as never,
      },
    });
  };

  const users = {
    requester: await seedRole('req1@test.local', 'REQUESTER', 'STUDENT'),
    requester2: await seedRole('req2@test.local', 'REQUESTER', 'CONTRACT_STAFF'),
    approver: await seedRole('app1@test.local', 'APPROVER', 'EMPLOYEE'),
    clinic: await seedRole('cli1@test.local', 'CLINIC', 'EMPLOYEE'),
    admin: await seedRole('adm1@test.local', 'ADMIN', 'EMPLOYEE'),
  };

  const login = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    const setCookies = (res.headers['set-cookie'] as unknown) as string[];
    const jar = setCookies.map((c) => c.split(';')[0]);
    cookies.set(email, jar);
    csrfTokens.set(email, res.body.csrfToken as string);
    return res.body;
  };

  await login('req1@test.local');
  if (process.env.TEST_DEBUG) {
    console.log('req1 jar:', JSON.stringify(cookies.get('req1@test.local')), 'csrf:', (csrfTokens.get('req1@test.local') ?? '').slice(0, 8));
  }
  await login('req2@test.local');
  await login('app1@test.local');
  await login('cli1@test.local');
  await login('adm1@test.local');

  const server = app.getHttpServer();
  const emailFor = (role: string): string =>
    role === 'APPROVER' ? 'app1@test.local'
    : role === 'CLINIC' ? 'cli1@test.local'
    : role === 'ADMIN' ? 'adm1@test.local'
    : role === 'REQUESTER2' ? 'req2@test.local'
    : 'req1@test.local';
  const as = (role: string): request.SuperTest<request.Test> => {
    const jar = cookies.get(emailFor(role))!.join('; ');
    const csrf = csrfTokens.get(emailFor(role))!;
    const agent = request(server);
    const method = (m: string) => (url: string) =>
      (agent as unknown as Record<string, (url: string) => request.Test>)[m](url)
        .set('Cookie', jar)
        .set('x-csrf-token', csrf)
        .set('X-Forwarded-For', '127.0.0.1');
    const wrapped: Record<string, (url: string) => request.Test> = {};
    for (const m of ['get', 'post', 'patch', 'put', 'delete']) {
      wrapped[m] = method(m);
    }
    return wrapped as unknown as request.SuperTest<request.Test>;
  };

  const cleanup = async () => {
    // Clean workflow data between tests; the five seeded users stay (they
    // are re-created wholesale by the next suite's createTestApp).
    await prisma.notification.deleteMany();
    await prisma.auditLog.deleteMany();
    await prisma.authorization.deleteMany();
    await prisma.passwordReset.deleteMany();
    await prisma.clinicAccessRequest.deleteMany();
    await prisma.allowedEmail.deleteMany();
    await prisma.systemSetting.deleteMany();
  };

  const close = async () => {
    await app.close();
  };

  return {
    app,
    prisma,
    as,
    jar: (role: string) => cookies.get(
      role === 'APPROVER' ? 'app1@test.local'
      : role === 'CLINIC' ? 'cli1@test.local'
      : role === 'ADMIN' ? 'adm1@test.local'
      : role === 'REQUESTER2' ? 'req2@test.local'
      : 'req1@test.local',
    )!,
    csrf: (role: string) => csrfTokens.get(
      role === 'APPROVER' ? 'app1@test.local'
      : role === 'CLINIC' ? 'cli1@test.local'
      : role === 'ADMIN' ? 'adm1@test.local'
      : role === 'REQUESTER2' ? 'req2@test.local'
      : 'req1@test.local',
    )!,
    cleanup,
    close,
    users,
  };
}
