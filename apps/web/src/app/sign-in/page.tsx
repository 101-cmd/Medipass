'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/hooks/use-session';
import { Button } from '@/components/button';
import { Field, TextInput } from '@/components/form-fields';
import { Wordmark } from '@/components/logo';
import type { SessionUser } from '@/types';

const schema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});
type FormData = z.infer<typeof schema>;

function SignInForm() {
  const router = useRouter();
  const { refresh } = useSession();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [orgName, setOrgName] = useState<string>('');

  useEffect(() => {
    api<{ organizationName: string }>('/settings/public')
      .then((s) => setOrgName(s.organizationName))
      .catch(() => undefined);
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormData) => {
    setError(null);
    try {
      await api<{ user: SessionUser }>('/auth/login', {
        method: 'POST',
        body: data,
      });
      // Refresh the shared session context so guarded routes accept us.
      await refresh();
      const next = params.get('next');
      const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
      router.push(safeNext);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to sign in. Please try again.');
    }
  };

  return (
    <main className="flex min-h-dvh flex-col bg-surface-1">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-10">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Wordmark />
          <p className="text-sm text-ink-600">
            Clinic access authorization
            {orgName ? ` · ${orgName}` : ''}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface-0 p-6">
          <h1 className="text-base font-semibold text-navy-900">Sign in</h1>
          <p className="mt-1 text-sm text-ink-600">
            Sign in to your MediPass account.
          </p>
          <form className="mt-5 flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            {error && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                {error}
              </p>
            )}
            <Field label="Email" htmlFor="email" error={errors.email?.message}>
              <TextInput
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.org"
                invalid={!!errors.email}
                {...register('email')}
              />
            </Field>
            <Field label="Password" htmlFor="password" error={errors.password?.message}>
              <TextInput
                id="password"
                type="password"
                autoComplete="current-password"
                invalid={!!errors.password}
                {...register('password')}
              />
            </Field>
            <Button type="submit" loading={isSubmitting} className="w-full">
              Sign in
            </Button>
          </form>
          <div className="mt-4 flex flex-col gap-2 text-center text-sm">
            <Link href="/forgot-password" className="font-medium text-teal-accent hover:underline">
              Forgot your password?
            </Link>
            <p className="text-ink-600">
              Need an account?{' '}
              <Link href="/sign-up" className="font-medium text-teal-accent hover:underline">
                Create one
              </Link>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function SignInPage() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
