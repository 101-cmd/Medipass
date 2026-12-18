'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Field, TextInput } from '@/components/form-fields';
import { Wordmark } from '@/components/logo';

const schema = z
  .object({
    password: z
      .string()
      .min(6, 'Must be 6 characters (at least 10 for administrators)')
      .regex(/[A-Z]/, 'Include an upper case letter')
      .regex(/[a-z]/, 'Include a lower case letter')
      .regex(/[0-9]/, 'Include a digit')
      .regex(/[^A-Za-z0-9]/, 'Include a symbol'),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, {
    path: ['confirm'],
    message: 'Passwords do not match',
  });
type FormData = z.infer<typeof schema>;

function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (!token) setError('This link is missing its token. Please request a new one.');
  }, [token]);

  const onSubmit = async (data: FormData) => {
    setError(null);
    try {
      await api('/auth/reset-password', {
        method: 'POST',
        body: { token, password: data.password },
      });
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to set the password.');
    }
  };

  return (
    <main className="flex min-h-dvh flex-col bg-surface-1">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-10">
        <div className="mb-8 flex justify-center">
          <Wordmark />
        </div>
        <div className="rounded-lg border border-line bg-surface-0 p-6">
          {done ? (
            <>
              <h1 className="text-base font-semibold text-navy-900">Password set</h1>
              <p className="mt-2 text-sm text-ink-900">
                Your password has been set. You can sign in now.
              </p>
              <Link
                href="/sign-in"
                className="mt-4 inline-block rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700"
              >
                Go to sign in
              </Link>
            </>
          ) : (
            <>
              <h1 className="text-base font-semibold text-navy-900">Set a new password</h1>
              <p className="mt-1 text-sm text-ink-600">
                Choose a strong password of exactly 6 characters (at least 10 for administrators).
              </p>
              <form className="mt-5 flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)} noValidate>
                {error && (
                  <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                    {error}
                  </p>
                )}
                <Field
                  label="New password"
                  htmlFor="password"
                  error={errors.password?.message}
                  hint="Upper case, lower case, digit and symbol."
                >
                  <TextInput
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    invalid={!!errors.password}
                    {...register('password')}
                  />
                </Field>
                <Field
                  label="Confirm password"
                  htmlFor="confirm"
                  error={errors.confirm?.message}
                >
                  <TextInput
                    id="confirm"
                    type="password"
                    autoComplete="new-password"
                    invalid={!!errors.confirm}
                    {...register('confirm')}
                  />
                </Field>
                <Button type="submit" loading={isSubmitting} className="w-full">
                  Set password
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
