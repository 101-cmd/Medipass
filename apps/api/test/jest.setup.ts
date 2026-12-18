/** Jest setup: runs before anything is imported. Configures the test database. */
import { join } from 'node:path';

process.env.NODE_ENV = 'test';
process.env.DATABASE_PROVIDER = 'sqlite';
// Single disposable database shared by the (runInBand) test run.
process.env.DATABASE_URL = `file:${join(__dirname, 'test.db')}`;
process.env.JWT_ACCESS_SECRET = 'test-access-secret-not-for-production-use';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-not-for-production-use';
process.env.TOKEN_ENCRYPTION_KEY = 'test-token-encryption-key';
process.env.ADMIN_REGISTRATION_PASSCODE = 'Mp8Kx4Rz9Tq2';
process.env.MAIL_TRANSPORT = 'mock';
process.env.PUBLIC_APP_URL = 'http://localhost:3000';
process.env.WEB_ORIGIN = 'http://localhost:3000';
process.env.RATE_LIMIT_AUTH = '1000';
process.env.RATE_LIMIT_VERIFY = '1000';
process.env.RATE_LIMIT_DEFAULT = '1000';
