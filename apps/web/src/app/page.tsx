'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/hooks/use-session';
import { Wordmark } from '@/components/logo';

/**
 * Entry point: routes to the dashboard (authenticated) or sign-in page
 * on the client. Renders a shell so the URL always answers directly.
 */
export default function Home() {
  const { user, loading } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      router.replace(user ? '/dashboard' : '/sign-in');
    }
  }, [loading, user, router]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-surface-1">
      <Wordmark />
      <div
        role="status"
        className="h-5 w-5 animate-spin rounded-full border-2 border-navy-700 border-t-transparent"
      >
        <span className="sr-only">Loading MediPass</span>
      </div>
    </main>
  );
}
