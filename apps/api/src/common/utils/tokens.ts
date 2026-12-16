import * as crypto from 'node:crypto';

/**
 * Secure token helpers for QR authorization.
 *
 * - Tokens are generated with the cryptographically secure random generator.
 * - Only SHA-256 hashes are stored in the database.
 * - The short code is a human-typeable fallback for manual verification and
 *   is equally single-use and rate-limited.
 */

// Unambiguous alphabet (no 0/O, 1/I) for manual entry.
const SHORT_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateVerificationToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function generateShortCode(): string {
  const bytes = crypto.randomBytes(12);
  const chars: string[] = [];
  for (let i = 0; i < 12; i++) {
    chars.push(SHORT_ALPHABET[bytes[i] % SHORT_ALPHABET.length]);
  }
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`;
}

export function hashToken(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** Normalizes a manually typed short code into canonical XXXX-XXXX-XXXX form. */
export function normalizeShortCode(input: string): string {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const groups: string[] = [];
  for (let i = 0; i < raw.length; i += 4) {
    groups.push(raw.slice(i, i + 4));
  }
  return groups.join('-');
}

export function generateReferenceNumber(): string {
  const year = new Date().getUTCFullYear();
  const random = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `MPR-${year}-${random}`;
}

export function generateActivationToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}
