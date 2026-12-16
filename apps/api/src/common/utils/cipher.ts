import * as crypto from 'node:crypto';

/**
 * AES-256-GCM envelope encryption for the raw QR token and short code.
 *
 * The database stores SHA-256 hashes (used for verification lookups) plus
 * an encrypted copy that only the API server can open. This lets the owner
 * re-open their slip while a database leak alone never reveals usable
 * tokens. Set TOKEN_ENCRYPTION_KEY (32-byte hex or any string).
 */
function getKey(): Buffer {
  const raw =
    process.env.TOKEN_ENCRYPTION_KEY ??
    (process.env.NODE_ENV === 'production'
      ? undefined
      : process.env.JWT_ACCESS_SECRET ?? 'medipass-dev-key');
  if (!raw) {
    throw new Error('TOKEN_ENCRYPTION_KEY is required in production');
  }
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${encrypted.toString('base64url')}.${tag.toString('base64url')}`;
}

export function decryptSecret(envelope: string): string | null {
  try {
    const [ivPart, dataPart, tagPart] = envelope.split('.');
    if (!ivPart || !dataPart || !tagPart) return null;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getKey(),
      Buffer.from(ivPart, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}
