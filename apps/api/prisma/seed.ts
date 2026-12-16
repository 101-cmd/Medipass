import 'dotenv/config';
/**
 * MediPass development seed script.
 *
 * Creates entirely FICTIONAL accounts and workflow data for local development
 * and the sandbox preview. Every person, email and reference below is invented.
 *
 * This script REFUSES to run when NODE_ENV is "production".
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'node:crypto';
import { encryptSecret } from '../src/common/utils/cipher';

const prisma = new PrismaClient();

const DEV_PASSWORD = 'Dev!Pass123'; // fictional development credential

function refuseProduction() {
  if (process.env.NODE_ENV === 'production') {
    console.error(
      '\nRefusing to seed: NODE_ENV is "production".\n' +
        'Seed data is fictional and for development only. It must never run against a production database.\n',
    );
    process.exit(1);
  }
}

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

async function main() {
  refuseProduction();

  console.log('Seeding fictional development data...');

  const hash = await argon2.hash(DEV_PASSWORD, { type: argon2.argon2id });

  // --- Users (all fictional) -------------------------------------------------
  const admin = await prisma.user.upsert({
    where: { email: 'admin@medipass.dev' },
    update: {},
    create: {
      firstName: 'Ada',
      lastName: 'Obi',
      email: 'admin@medipass.dev',
      passwordHash: hash,
      role: 'ADMIN',
      category: 'EMPLOYEE',
      memberReference: 'STF-00001',
      isActive: true,
    },
  });

  const approver = await prisma.user.upsert({
    where: { email: 'approver@medipass.dev' },
    update: {},
    create: {
      firstName: 'Grace',
      lastName: 'Adeyemi',
      email: 'approver@medipass.dev',
      passwordHash: hash,
      role: 'APPROVER',
      category: 'EMPLOYEE',
      memberReference: 'STF-00002',
      isActive: true,
    },
  });

  const clinic = await prisma.user.upsert({
    where: { email: 'clinic@medipass.dev' },
    update: {},
    create: {
      firstName: 'Tunde',
      lastName: 'Balogun',
      email: 'clinic@medipass.dev',
      passwordHash: hash,
      role: 'CLINIC',
      category: 'EMPLOYEE',
      memberReference: 'STF-00003',
      isActive: true,
    },
  });

  const requester = await prisma.user.upsert({
    where: { email: 'requester@medipass.dev' },
    update: {},
    create: {
      firstName: 'Chidi',
      lastName: 'Nwosu',
      email: 'requester@medipass.dev',
      passwordHash: hash,
      role: 'REQUESTER',
      category: 'STUDENT',
      memberReference: 'STD-10023',
      isActive: true,
    },
  });

  const requester2 = await prisma.user.upsert({
    where: { email: 'amaka@medipass.dev' },
    update: {},
    create: {
      firstName: 'Amaka',
      lastName: 'Eze',
      email: 'amaka@medipass.dev',
      passwordHash: hash,
      role: 'REQUESTER',
      category: 'CONTRACT_STAFF',
      memberReference: 'CTR-00551',
      isActive: true,
    },
  });

  // --- System settings -------------------------------------------------------
  const settings: Record<string, string> = {
    organizationName: 'Meridian Health Organization',
    defaultValidityHours: '72',
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.systemSetting.upsert({
      where: { key },
      update: {},
      create: { key, value, updatedById: admin.id },
    });
  }

  // --- Requests in different states -----------------------------------------
  let seq = 1;
  const ref = () =>
    `MPR-${new Date().getFullYear()}-${String(seq++).padStart(6, '0')}`;

  function tokenPair() {
    const token = crypto.randomBytes(32).toString('base64url');
    const shortCode = Array.from({ length: 3 }, () =>
      crypto.randomBytes(4).toString('base64url').replace(/[^A-Z2-9a-z]/gi, '').toUpperCase().slice(0, 4).padEnd(4, '2'),
    ).join('-');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const shortCodeHash = crypto.createHash('sha256').update(shortCode).digest('hex');
    return {
      token,
      shortCode,
      tokenHash,
      shortCodeHash,
      tokenCipher: encryptSecret(token),
      shortCodeCipher: encryptSecret(shortCode),
    };
  }

  // PENDING request
  await prisma.clinicAccessRequest.create({
    data: {
      referenceNumber: ref(),
      requesterId: requester.id,
      category: 'STUDENT',
      purpose: 'Routine consultation visit requested for Thursday.',
      status: 'PENDING',
    },
  });

  // APPROVED with active authorization (not yet checked in)
  {
    const r = await prisma.clinicAccessRequest.create({
      data: {
        referenceNumber: ref(),
        requesterId: requester.id,
        category: 'STUDENT',
        purpose: 'Follow-up appointment booked with the clinic.',
        status: 'APPROVED',
        decidedAt: new Date(),
        decidedById: approver.id,
        decisionNote: 'Approved. Visit the clinic before the end of the week.',
      },
    });
    const t = tokenPair();
    await prisma.authorization.create({
      data: {
        requestId: r.id,
        tokenHash: t.tokenHash,
        shortCodeHash: t.shortCodeHash,
        tokenCipher: t.tokenCipher,
        shortCodeCipher: t.shortCodeCipher,
        expiresAt: daysFromNow(2),
        status: 'ACTIVE',
      },
    });
  }

  // CHECKED_IN visit (checked in, awaiting completion)
  {
    const r = await prisma.clinicAccessRequest.create({
      data: {
        referenceNumber: ref(),
        requesterId: requester2.id,
        category: 'CONTRACT_STAFF',
        purpose: 'Scheduled health screening appointment.',
        status: 'CHECKED_IN',
        decidedAt: new Date(Date.now() - 3 * 3600 * 1000),
        decidedById: approver.id,
        decisionNote: 'Approved for today.',
      },
    });
    const t = tokenPair();
    await prisma.authorization.create({
      data: {
        requestId: r.id,
        tokenHash: t.tokenHash,
        shortCodeHash: t.shortCodeHash,
        tokenCipher: t.tokenCipher,
        shortCodeCipher: t.shortCodeCipher,
        expiresAt: daysFromNow(1),
        checkedInAt: new Date(Date.now() - 1800 * 1000),
        checkedInById: clinic.id,
        status: 'CHECKED_IN',
      },
    });
  }

  // COMPLETED visit
  {
    const r = await prisma.clinicAccessRequest.create({
      data: {
        referenceNumber: ref(),
        requesterId: requester2.id,
        category: 'CONTRACT_STAFF',
        purpose: 'Blood pressure review appointment.',
        status: 'COMPLETED',
        decidedAt: new Date(Date.now() - 26 * 3600 * 1000),
        decidedById: approver.id,
        decisionNote: 'Approved.',
      },
    });
    const t = tokenPair();
    await prisma.authorization.create({
      data: {
        requestId: r.id,
        tokenHash: t.tokenHash,
        shortCodeHash: t.shortCodeHash,
        tokenCipher: t.tokenCipher,
        shortCodeCipher: t.shortCodeCipher,
        expiresAt: new Date(Date.now() - 20 * 3600 * 1000),
        checkedInAt: new Date(Date.now() - 25 * 3600 * 1000),
        checkedInById: clinic.id,
        completedAt: new Date(Date.now() - 24 * 3600 * 1000),
        completedById: clinic.id,
        status: 'COMPLETED',
      },
    });
  }

  // REJECTED request
  await prisma.clinicAccessRequest.create({
    data: {
      referenceNumber: ref(),
      requesterId: requester2.id,
      category: 'CONTRACT_STAFF',
      purpose: 'Requesting clinic visit during audit week.',
      status: 'REJECTED',
      decidedAt: new Date(Date.now() - 48 * 3600 * 1000),
      decidedById: approver.id,
      decisionNote: 'Clinic access is restricted during the audit week. Please resubmit next week.',
    },
  });

  // --- Notifications --------------------------------------------------------
  await prisma.notification.create({
    data: {
      userId: requester.id,
      type: 'REQUEST_APPROVED',
      title: 'Request approved',
      message: 'Your clinic access request was approved. Open your authorization slip for the QR code.',
      link: '/requests',
    },
  });
  await prisma.notification.create({
    data: {
      userId: admin.id,
      type: 'SYSTEM',
      title: 'Welcome to MediPass',
      message: 'Development seed data was loaded successfully.',
      link: '/admin',
    },
  });

  console.log('Seed complete. Fictional development accounts:');
  console.table([
    { role: 'ADMIN', email: 'admin@medipass.dev', password: DEV_PASSWORD },
    { role: 'APPROVER', email: 'approver@medipass.dev', password: DEV_PASSWORD },
    { role: 'CLINIC', email: 'clinic@medipass.dev', password: DEV_PASSWORD },
    { role: 'REQUESTER', email: 'requester@medipass.dev', password: DEV_PASSWORD },
    { role: 'REQUESTER', email: 'amaka@medipass.dev', password: DEV_PASSWORD },
  ]);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
