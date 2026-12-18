'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Field, TextInput } from '@/components/form-fields';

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

/** Shared password-set form for reset-password and account activation. */
export function ResetForm({ token, purpose }: { token: string; purpose: 'reset' | 'activate' }) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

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

  if (done) {
    return (
      <div className="mt-5">
        <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Password set successfully.
        </p>
        <Link
          href="/sign-in"
          className="mt-4 inline-block rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700"
        >
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form className="mt-5 flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)} noValidate>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      )}
      <Field
        label="Password"
        htmlFor="reset-password"
        error={errors.password?.message}
        hint="Exactly 6 characters (at least 10 for administrators) with upper case, lower case, digit and symbol."
      >
        <TextInput
          id="reset-password"
          type="password"
          autoComplete="new-password"
          invalid={!!errors.password}
          {...register('password')}
        />
      </Field>
      <Field label="Confirm password" htmlFor="reset-confirm" error={errors.confirm?.message}>
        <TextInput
          id="reset-confirm"
          type="password"
          autoComplete="new-password"
          invalid={!!errors.confirm}
          {...register('confirm')}
        />
      </Field>
      <Button type="submit" loading={isSubmitting} className="w-full">
        {purpose === 'activate' ? 'Activate account' : 'Set password'}
      </Button>
    </form>
  );
}
