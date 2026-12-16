'use client';

import { useSession } from '@/hooks/use-session';
import type { Role } from '@/types';

/**
 * Client-side role gate for page shells. This is a UX convenience only —
 * the backend enforces roles and ownership on every endpoint.
 */
export function RequireRole({
  roles,
  children,
}: {
  roles: Role[];
  children: React.ReactNode;
}) {
  const { user, loading } = useSession();

  if (loading || !user) {
    return (
      <div className="flex min-h-40 items-center justify-center">
        <div
          role="status"
          className="h-5 w-5 animate-spin rounded-full border-2 border-navy-700 border-t-transparent"
        >
          <span className="sr-only">Loading</span>
        </div>
      </div>
    );
  }

  if (!roles.includes(user.role)) {
    return (
      <div className="rounded-lg border border-line bg-surface-0 p-8 text-center">
        <h1 className="text-lg font-semibold text-navy-900">Not available for your role</h1>
        <p className="mt-2 text-sm text-ink-600">
          This area is limited to other user roles. Use the navigation to reach your pages.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
