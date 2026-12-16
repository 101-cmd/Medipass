'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Field, TextInput } from '@/components/form-fields';
import { Wordmark } from '@/components/logo';

const schema = z.object({ email: z.string().email('Enter a valid email address') });
type FormData = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const onSubmit = async (data: FormData) => {
    setError(null);
    try {
      await api('/auth/forgot-password', { method: 'POST', body: data });
      setSent(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to send the reset email.');
    }
  };

  return (
    <main className="flex min-h-dvh flex-col bg-surface-1">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-10">
        <div className="mb-8 flex justify-center">
          <Wordmark />
        </div>
        <div className="rounded-lg border border-line bg-surface-0 p-6">
          <h1 className="text-base font-semibold text-navy-900">Reset your password</h1>
          {sent ? (
            <div className="mt-4">
              <p className="text-sm text-ink-900">
                If an account exists for that email, a reset link is on its way. The link is
                valid for one hour.
              </p>
              <p className="mt-3 text-sm text-ink-600">
                Check your inbox (in development, the link is written to the API log). Then
                use the link to set a new password.
              </p>
              <Link
                href="/sign-in"
                className="mt-4 inline-block text-sm font-medium text-teal-accent hover:underline"
              >
                Back to sign in
              </Link>
            </div>
          ) : (
            <>
              <p className="mt-1 text-sm text-ink-600">
                Enter your email and we will send a reset link.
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
                    invalid={!!errors.email}
                    {...register('email')}
                  />
                </Field>
                <Button type="submit" loading={isSubmitting} className="w-full">
                  Send reset link
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
