'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useSession } from '@/hooks/use-session';
import { api } from '@/lib/api';
import { Wordmark } from '@/components/logo';
import { formatDateTime, CATEGORY_LABELS } from '@/lib/format';
import type { VerificationResult } from '@/types';

/**
 * Public landing page for a scanned verification URL.
 *
 * Clinic personnel normally verify inside the authenticated scanner page.
 * If someone opens the URL directly (for example with a phone camera),
 * this page explains what to do without exposing any personal data:
 * unauthenticated visitors learn nothing about the authorization.
 */
export default function VerifyTokenPage() {
  const { token } = useParams<{ token: string }>();
  const { user, loading } = useSession();
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [busy, setBusy] = useState(false);

  const canVerify = !loading && (user?.role === 'CLINIC' || user?.role === 'ADMIN');

  useEffect(() => {
    if (canVerify && token) {
      setBusy(true);
      api<VerificationResult>('/verification/verify', { method: 'POST', body: { code: token } })
        .then(setResult)
        .catch(() => setResult(null))
        .finally(() => setBusy(false));
    }
  }, [canVerify, token]);

  const auth = result?.authorization;

  return (
    <main className="flex min-h-dvh flex-col bg-surface-1">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="mb-6 flex justify-center">
          <Wordmark />
        </div>
        <div className="rounded-lg border border-line bg-surface-0 p-6">
          {loading || busy ? (
            <p className="text-sm text-ink-600">Checking…</p>
          ) : canVerify ? (
            result ? (
              result.outcome === 'VALID' ? (
                <>
                  <h1 className="text-base font-semibold text-emerald-900">
                    Valid — ready for check-in
                  </h1>
                  {auth && (
                    <dl className="mt-4 grid grid-cols-2 gap-3">
                      <div>
                        <dt className="text-xs text-ink-600">Requester</dt>
                        <dd className="text-sm font-medium">{auth.requesterName}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-600">Category</dt>
                        <dd className="text-sm">{CATEGORY_LABELS[auth.requesterCategory] ?? auth.requesterCategory}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-600">Reference</dt>
                        <dd className="text-sm">{auth.referenceNumber}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-600">Valid until</dt>
                        <dd className="text-sm">{formatDateTime(auth.expiresAt)}</dd>
                      </div>
                    </dl>
                  )}
                  <Link
                    href="/clinic/scan"
                    className="mt-5 inline-block rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700"
                  >
                    Continue check-in
                  </Link>
                </>
              ) : (
                <>
                  <h1 className="text-base font-semibold text-red-800">{result.message}</h1>
                  <p className="mt-2 text-sm text-ink-600">
                    This code cannot be used for check-in. Ask the requester to contact their
                    administrator if they believe this is an error.
                  </p>
                </>
              )
            ) : (
              <>
                <h1 className="text-base font-semibold text-navy-900">Could not verify</h1>
                <p className="mt-2 text-sm text-ink-600">
                  The verification service could not be reached. Try again in the scanner page.
                </p>
              </>
            )
          ) : (
            <>
              <h1 className="text-base font-semibold text-navy-900">MediPass authorization link</h1>
              <p className="mt-2 text-sm text-ink-900">
                This link belongs to a clinic access authorization. It can only be verified by
                authorized clinic personnel.
              </p>
              <p className="mt-3 text-sm text-ink-600">
                Clinic staff: sign in and use the verification screen, or scan the QR code with
                the in-app scanner. This page does not reveal any information about the
                authorization.
              </p>
              <Link
                href="/sign-in"
                className="mt-5 inline-block rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700"
              >
                Sign in
              </Link>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
