'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/hooks/use-session';
import { Button } from '@/components/button';
import { Field, Select, TextInput } from '@/components/form-fields';
import { Wordmark } from '@/components/logo';
import type { SessionUser } from '@/types';

const schema = z
  .object({
    accountType: z.enum(['MEMBER', 'ADMIN']),
    firstName: z.string().trim().min(1, 'First name is required').max(50),
    lastName: z.string().trim().min(1, 'Last name is required').max(50),
    email: z.string().trim().email('Enter a valid email address'),
    category: z.enum(['STUDENT', 'CONTRACT_STAFF', 'EMPLOYEE', 'OTHER']),
    memberReference: z
      .string()
      .trim()
      .refine((v) => v === '' || (v.length >= 3 && v.length <= 30), {
        message: 'Member reference must be 3–30 characters',
      })
      .optional(),
    adminPasscode: z.string().trim().optional(),
    password: z
      .string()
      .min(10, 'At least 10 characters')
      .regex(/[A-Z]/, 'Include an upper case letter')
      .regex(/[a-z]/, 'Include a lower case letter')
      .regex(/[0-9]/, 'Include a digit')
      .regex(/[^A-Za-z0-9]/, 'Include a symbol'),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, {
    path: ['confirm'],
    message: 'Passwords do not match',
  })
  .refine((d) => d.accountType !== 'ADMIN' || (d.adminPasscode?.length ?? 0) > 0, {
    path: ['adminPasscode'],
    message: 'Enter the administrator passcode',
  });

type FormData = z.infer<typeof schema>;

type RegisterResponse =
  | { status: 'ACTIVE'; user: SessionUser }
  | { status: 'PENDING_APPROVAL'; email: string; message: string };

export default function SignUpPage() {
  const router = useRouter();
  const { refresh } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [orgName, setOrgName] = useState<string>('');
  const [pendingInfo, setPendingInfo] = useState<{ email: string; message: string } | null>(null);

  useEffect(() => {
    api<{ organizationName: string }>('/settings/public')
      .then((s) => setOrgName(s.organizationName))
      .catch(() => undefined);
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { accountType: 'MEMBER', category: 'STUDENT' },
  });

  const accountType = watch('accountType');

  const onSubmit = async (data: FormData) => {
    setError(null);
    try {
      const res = await api<RegisterResponse>('/auth/register', {
        method: 'POST',
        body: {
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          category: data.category,
          memberReference: data.memberReference || undefined,
          password: data.password,
          ...(data.accountType === 'ADMIN' && data.adminPasscode
            ? { adminPasscode: data.adminPasscode }
            : {}),
        },
      });
      if (res.status === 'ACTIVE') {
        await refresh();
        router.push('/dashboard');
        router.refresh();
      } else {
        setPendingInfo({ email: res.email, message: res.message });
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to create account. Please try again.');
    }
  };

  return (
    <main className="flex min-h-dvh flex-col bg-surface-1">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Wordmark />
          <p className="text-sm text-ink-600">
            Clinic access authorization
            {orgName ? ` · ${orgName}` : ''}
          </p>
        </div>
        <div className="rounded-lg border border-line bg-surface-0 p-6">
          {pendingInfo ? (
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-status-pending-bg px-2.5 py-0.5 text-xs font-medium text-status-pending-fg">
                Awaiting administrator approval
              </span>
              <h1 className="mt-3 text-base font-semibold text-navy-900">
                Account created
              </h1>
              <p className="mt-2 text-sm text-ink-900">{pendingInfo.message}</p>
              <p className="mt-2 text-xs text-ink-600">
                Registered email: <strong>{pendingInfo.email}</strong>
              </p>
              <Link
                href="/sign-in"
                className="mt-5 inline-block w-full rounded-md bg-navy-900 px-4 py-2 text-center text-sm font-medium text-white hover:bg-navy-700"
              >
                Go to sign in
              </Link>
            </div>
          ) : (
            <>
              <h1 className="text-base font-semibold text-navy-900">Create account</h1>
              <p className="mt-1 text-sm text-ink-600">
                Register for MediPass access. Accounts require your email to be authorized by an
                administrator before you can sign in.
              </p>
              <form className="mt-5 flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)} noValidate>
                {error && (
                  <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                    {error}
                  </p>
                )}
                <Field label="Account type" htmlFor="su-account-type">
                  <Select id="su-account-type" {...register('accountType')}>
                    <option value="MEMBER">Member</option>
                    <option value="ADMIN">Administrator (passcode required)</option>
                  </Select>
                </Field>
                {accountType === 'ADMIN' && (
                  <Field
                    label="Administrator passcode"
                    htmlFor="su-admin-passcode"
                    error={errors.adminPasscode?.message}
                    hint="Enter the 12-character administrator registration passcode."
                  >
                    <TextInput
                      id="su-admin-passcode"
                      type="password"
                      maxLength={12}
                      autoComplete="off"
                      invalid={!!errors.adminPasscode}
                      {...register('adminPasscode')}
                    />
                  </Field>
                )}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="First name" htmlFor="su-first" error={errors.firstName?.message}>
                    <TextInput
                      id="su-first"
                      autoComplete="given-name"
                      invalid={!!errors.firstName}
                      {...register('firstName')}
                    />
                  </Field>
                  <Field label="Last name" htmlFor="su-last" error={errors.lastName?.message}>
                    <TextInput
                      id="su-last"
                      autoComplete="family-name"
                      invalid={!!errors.lastName}
                      {...register('lastName')}
                    />
                  </Field>
                </div>
                <Field label="Email" htmlFor="su-email" error={errors.email?.message}>
                  <TextInput
                    id="su-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.org"
                    invalid={!!errors.email}
                    {...register('email')}
                  />
                </Field>
                <Field label="Account type" htmlFor="su-account-type">
                  <Select id="su-account-type" {...register('accountType')}>
                    <option value="MEMBER">Member</option>
                    <option value="ADMIN">Administrator (passcode required)</option>
                  </Select>
                </Field>
                {accountType === 'ADMIN' && (
                  <Field
                    label="Administrator passcode"
                    htmlFor="su-admin-passcode"
                    error={errors.adminPasscode?.message}
                    hint="Enter the 12-character administrator registration passcode."
                  >
                    <TextInput
                      id="su-admin-passcode"
                      type="password"
                      maxLength={12}
                      autoComplete="off"
                      invalid={!!errors.adminPasscode}
                      {...register('adminPasscode')}
                    />
                  </Field>
                )}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Category" htmlFor="su-category" error={errors.category?.message}>
                    <Select id="su-category" {...register('category')}>
                      <option value="STUDENT">Student</option>
                      <option value="CONTRACT_STAFF">Contract staff</option>
                      <option value="EMPLOYEE">Employee</option>
                      <option value="OTHER">Other</option>
                    </Select>
                  </Field>
                  <Field
                    label="Member reference (optional)"
                    htmlFor="su-ref"
                    error={errors.memberReference?.message}
                  >
                    <TextInput
                      id="su-ref"
                      placeholder="e.g. STD-10023"
                      invalid={!!errors.memberReference}
                      {...register('memberReference')}
                    />
                  </Field>
                </div>
                <Field
                  label="Password"
                  htmlFor="su-password"
                  error={errors.password?.message}
                  hint="At least 10 characters with upper case, lower case, digit and symbol."
                >
                  <TextInput
                    id="su-password"
                    type="password"
                    autoComplete="new-password"
                    invalid={!!errors.password}
                    {...register('password')}
                  />
                </Field>
                <Field label="Confirm password" htmlFor="su-confirm" error={errors.confirm?.message}>
                  <TextInput
                    id="su-confirm"
                    type="password"
                    autoComplete="new-password"
                    invalid={!!errors.confirm}
                    {...register('confirm')}
                  />
                </Field>
                <Button type="submit" loading={isSubmitting} className="w-full">
                  Create account
                </Button>
              </form>
              <p className="mt-4 text-center text-sm text-ink-600">
                Already have an account?{' '}
                <Link href="/sign-in" className="font-medium text-teal-accent hover:underline">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
