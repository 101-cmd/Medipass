'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/hooks/use-session';
import { ArrowRightIcon, AuthCard } from '@/components/auth-card';
import { Button } from '@/components/button';
import { Field, TextInput } from '@/components/form-fields';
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
    <AuthCard
      title="Sign in to your account"
      subtitle={
        orgName
          ? `Access clinic authorization for ${orgName}`
          : 'Access your clinic authorization dashboard'
      }
      footer={
        <p>
          Don&apos;t have an account?{' '}
          <Link href="/sign-up" className="font-semibold text-teal-accent hover:underline">
            Create one
          </Link>
        </p>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)} noValidate>
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
            {error}
          </p>
        )}
        <Field label="Email address" htmlFor="email" error={errors.email?.message}>
          <TextInput
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.org"
            uiSize="lg"
            invalid={!!errors.email}
            {...register('email')}
          />
        </Field>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="password" className="text-sm font-medium text-ink-900">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-teal-accent hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <TextInput
            id="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••••••"
            uiSize="lg"
            invalid={!!errors.password}
            {...register('password')}
          />
          {errors.password?.message && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {errors.password.message}
            </p>
          )}
        </div>
        <Button
          type="submit"
          loading={isSubmitting}
          className="mt-2 w-full rounded-full py-3.5 text-sm font-semibold sm:text-base"
        >
          <span>Sign In</span>
          {!isSubmitting && <ArrowRightIcon />}
        </Button>
      </form>
    </AuthCard>
  );
}

export default function SignInPage() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
