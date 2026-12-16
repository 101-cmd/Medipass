import {
  generateShortCode,
  generateVerificationToken,
  hashToken,
  normalizeShortCode,
  generateReferenceNumber,
  generateActivationToken,
} from '../src/common/utils/tokens';
import { encryptSecret, decryptSecret } from '../src/common/utils/cipher';
import { containsFilter } from '../src/common/utils/prisma-filters';
import { MailService } from '../src/mail/mail.service';
import { VerificationService } from '../src/verification/verification.service';

describe('token utilities (unit)', () => {
  it('generates 256-bit base64url tokens without padding', () => {
    const token = generateVerificationToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('generates tokens that are unpredictable (no collisions in 1000 draws)', () => {
    const set = new Set(Array.from({ length: 1000 }, () => generateVerificationToken()));
    expect(set.size).toBe(1000);
  });

  it('hashes tokens deterministically to distinct values', () => {
    const a = generateVerificationToken();
    const b = generateVerificationToken();
    expect(hashToken(a)).not.toEqual(hashToken(b));
    expect(hashToken(a)).toHaveLength(64); // sha256 hex
    expect(hashToken(a)).toEqual(hashToken(a));
  });

  it('generates short codes in XXXX-XXXX-XXXX form from the safe alphabet', () => {
    const code = generateShortCode();
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
    expect(code).not.toMatch(/[O0I1]/);
  });

  it('normalizes manually typed short codes (case, spacing, dashes)', () => {
    expect(normalizeShortCode('abcd-efgh-jklm')).toBe('ABCD-EFGH-JKLM');
    expect(normalizeShortCode('abcd efgh jklm')).toBe('ABCD-EFGH-JKLM');
    expect(normalizeShortCode('abcdefghjklm')).toBe('ABCD-EFGH-JKLM');
    expect(normalizeShortCode(' abcd-efgh-jklm ')).toBe('ABCD-EFGH-JKLM');
  });

  it('generates human-readable, non-secret reference numbers', () => {
    const ref = generateReferenceNumber();
    expect(ref).toMatch(/^MPR-\d{4}-[0-9A-F]{8}$/);
  });

  it('generates activation tokens of sufficient entropy', () => {
    const token = generateActivationToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
  });

  it('extracts tokens from verification URLs', () => {
    const token = generateVerificationToken();
    expect(VerificationService.extractToken(`http://localhost:3000/v/${token}`)).toBe(token);
    expect(VerificationService.extractToken(`https://app.example.org/v/${token}?x=1`)).toBe(token);
    expect(VerificationService.extractToken(token)).toBe(token);
  });
});

describe('cipher (unit)', () => {
  it('round-trips secrets', () => {
    const token = generateVerificationToken();
    const envelope = encryptSecret(token);
    expect(envelope).not.toContain(token);
    expect(decryptSecret(envelope)).toBe(token);
  });

  it('produces different envelopes for the same secret (random IV)', () => {
    expect(encryptSecret('same')).not.toEqual(encryptSecret('same'));
  });

  it('returns null for tampered envelopes', () => {
    const envelope = encryptSecret('secret');
    const tampered = envelope.slice(0, -4) + 'AAAA';
    expect(decryptSecret(tampered)).toBeNull();
  });
});

describe('prisma-filters (unit)', () => {
  it('omits insensitive mode for sqlite and includes it for postgresql', () => {
    const prev = process.env.DATABASE_PROVIDER;
    try {
      process.env.DATABASE_PROVIDER = 'sqlite';
      expect(containsFilter('Ada')).toEqual({ contains: 'Ada' });
      process.env.DATABASE_PROVIDER = 'postgresql';
      expect(containsFilter('Ada')).toEqual({ contains: 'Ada', mode: 'insensitive' });
    } finally {
      process.env.DATABASE_PROVIDER = prev;
    }
  });
});

describe('mail service (unit)', () => {
  it('uses mock adapter when MAIL_TRANSPORT=mock and handles Nodemailer errors safely', async () => {
    const mail = new MailService();
    const prevTransport = process.env.MAIL_TRANSPORT;
    const prevHost = process.env.SMTP_HOST;
    const prevPort = process.env.SMTP_PORT;
    try {
      process.env.MAIL_TRANSPORT = 'mock';
      const mocked = await mail.send({
        to: 'user@test.local',
        subject: 'Test',
        text: 'Hello',
      });
      expect(mocked).toEqual({ delivered: false, transport: 'mock' });

      process.env.MAIL_TRANSPORT = 'nodemailer';
      process.env.SMTP_HOST = '127.0.0.1';
      process.env.SMTP_PORT = '1';
      const safe = await mail.sendSafe({
        to: 'user@test.local',
        subject: 'Test',
        text: 'Hello',
      });
      expect(safe.delivered).toBe(false);
      expect(safe.transport).toBe('nodemailer');
      expect(safe.error).toBeTruthy();
    } finally {
      mail.onModuleDestroy();
      process.env.MAIL_TRANSPORT = prevTransport;
      process.env.SMTP_HOST = prevHost;
      process.env.SMTP_PORT = prevPort;
    }
  });
});
