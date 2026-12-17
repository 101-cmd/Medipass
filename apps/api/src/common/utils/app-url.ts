/**
 * Resolves the public origin for links (QR verification URLs, activation/reset emails)
 * and allowed CORS origins across local dev, Docker, and Vercel deployments.
 */
export function getPublicAppUrl(): string {
  if (process.env.PUBLIC_APP_URL) {
    return process.env.PUBLIC_APP_URL.replace(/\/$/, '');
  }
  if (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return 'http://localhost:3000';
}

export function getAllowedOrigins(): string[] {
  if (process.env.WEB_ORIGIN) {
    return process.env.WEB_ORIGIN.split(',')
      .map((o) => o.trim().replace(/\/$/, ''))
      .filter(Boolean);
  }
  const origins = new Set<string>();
  if (process.env.PUBLIC_APP_URL) {
    origins.add(process.env.PUBLIC_APP_URL.replace(/\/$/, ''));
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    origins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }
  if (process.env.VERCEL_URL) {
    origins.add(`https://${process.env.VERCEL_URL}`);
  }
  if (origins.size === 0) {
    origins.add('http://localhost:3000');
  }
  return Array.from(origins);
}
