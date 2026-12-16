import type { NextConfig } from 'next';

/**
 * The frontend talks only to the NestJS backend via the same-origin
 * runtime proxy at `/api/v1/[...path]`, so `API_PROXY_TARGET` is resolved
 * at runtime rather than baked in at build time.
 */
const nextConfig: NextConfig = {
  poweredByHeader: false,
  output: 'standalone',
};

export default nextConfig;
