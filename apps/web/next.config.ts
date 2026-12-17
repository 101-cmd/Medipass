import type { NextConfig } from 'next';

/**
 * The frontend talks only to the NestJS backend.
 * - On Vercel, `/api/(.*)` routes directly to the `api` service and any
 *   server-side calls from `web` resolve `process.env.API_URL` via the
 *   service binding in `vercel.json`.
 * - In Docker/local `next start`, `/api/v1/[...path]` proxies to `API_PROXY_TARGET`.
 */
const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(process.env.VERCEL ? {} : { output: 'standalone' as const }),
};

export default nextConfig;
