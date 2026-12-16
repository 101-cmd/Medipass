'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';

/**
 * Account activation / first password setup for administrator-created users.
 * Verifies the token, then renders the shared password form (reuse of the
 * reset-password flow with a different heading).
 */
import { ResetForm } from '@/components/reset-form';
import { Wordmark } from '@/components/logo';

function ActivationInner() {
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<'checking' | 'valid' | 'invalid'>('checking');
  const [firstName, setFirstName] = useState('');

  useEffect(() => {
    if (!token) {
      setState('invalid');
      return;
    }
    api<{ valid: boolean; firstName?: string }>(`/auth/activation/${encodeURIComponent(token)}`)
      .then((r) => {
        if (r.valid) {
          setFirstName(r.firstName ?? '');
          setState('valid');
        } else {
          setState('invalid');
        }
      })
      .catch(() => setState('invalid'));
  }, [token]);

  return (
    <main className="flex min-h-dvh flex-col bg-surface-1">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-10">
        <div className="mb-8 flex justify-center">
          <Wordmark />
        </div>
        <div className="rounded-lg border border-line bg-surface-0 p-6">
          {state === 'checking' && <p className="text-sm text-ink-600">Checking your link…</p>}
          {state === 'invalid' && (
            <>
              <h1 className="text-base font-semibold text-navy-900">Link not valid</h1>
              <p className="mt-2 text-sm text-ink-900">
                This activation link is invalid, expired or already used. Ask your
                administrator to send a new one.
              </p>
            </>
          )}
          {state === 'valid' && (
            <>
              <h1 className="text-base font-semibold text-navy-900">
                Welcome{firstName ? `, ${firstName}` : ''}
              </h1>
              <p className="mt-1 text-sm text-ink-600">
                Set the password for your MediPass account.
              </p>
              <ResetForm token={token} purpose="activate" />
            </>
          )}
        </div>
      </div>
    </main>
  );
}

export default function ActivateAccountPage() {
  return (
    <Suspense>
      <ActivationInner />
    </Suspense>
  );
}
