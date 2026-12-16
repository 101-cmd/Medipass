import 'dotenv/config';
/**
 * Production bootstrap: creates the first System Administrator account
 * from environment variables. Safe to run once against production.
 *
 *   NODE_ENV=production \
 *   BOOTSTRAP_ADMIN_EMAIL=... BOOTSTRAP_ADMIN_PASSWORD=... \
 *   BOOTSTRAP_ADMIN_FIRST_NAME=... BOOTSTRAP_ADMIN_LAST_NAME=... \
 *   npm run bootstrap:admin
 *
 * The password is read from the environment, never stored, and the script
 * refuses weak passwords. It exits with an error if the account exists.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? '';
const firstName = process.env.BOOTSTRAP_ADMIN_FIRST_NAME?.trim();
const lastName = process.env.BOOTSTRAP_ADMIN_LAST_NAME?.trim();

function fail(msg: string): never {
  console.error(`\nBootstrap failed: ${msg}\n`);
  process.exit(1);
}

async function main() {
  if (!email) fail('BOOTSTRAP_ADMIN_EMAIL is required.');
  if (!firstName || !lastName) fail('BOOTSTRAP_ADMIN_FIRST_NAME and BOOTSTRAP_ADMIN_LAST_NAME are required.');
  if (password.length < 12) fail('Password must be at least 12 characters long.');
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    fail('Password must contain upper case, lower case and digits.');
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) fail(`A user with email ${email} already exists. Bootstrap only creates the first administrator.`);

  const hash = await argon2.hash(password, { type: argon2.argon2id });
  const admin = await prisma.user.create({
    data: {
      email,
      firstName,
      lastName,
      passwordHash: hash,
      role: 'ADMIN',
      category: 'EMPLOYEE',
      isActive: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: admin.id,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: admin.id,
      metadata: JSON.stringify({ source: 'bootstrap', role: 'ADMIN' }),
    },
  });

  console.log(`Administrator account created: ${email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
