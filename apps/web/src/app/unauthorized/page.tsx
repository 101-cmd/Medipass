import Link from 'next/link';
import { Wordmark } from '@/components/logo';

export default function UnauthorizedPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-surface-1 px-4 text-center">
      <Wordmark />
      <div className="max-w-md">
        <h1 className="text-xl font-semibold text-navy-900">Access denied</h1>
        <p className="mt-2 text-sm text-ink-600">
          Your account does not have permission to view that page. If you believe this is a
          mistake, contact your administrator.
        </p>
        <Link
          href="/dashboard"
          className="mt-5 inline-block rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700"
        >
          Back to dashboard
        </Link>
      </div>
    </main>
  );
}
