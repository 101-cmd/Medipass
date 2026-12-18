'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/hooks/use-session';
import { ArrowRightIcon, AuthCard } from '@/components/auth-card';
import { Button } from '@/components/button';
import { Field, Select, TextInput } from '@/components/form-fields';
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
      .min(6, 'Must be 6 characters')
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
  })
  .refine((d) => d.accountType === 'ADMIN' || d.password.length === 6, {
    path: ['password'],
    message: 'Password must be exactly 6 characters',
  })
  .refine((d) => d.accountType !== 'ADMIN' || d.password.length >= 10, {
    path: ['password'],
    message: 'At least 10 characters for administrator accounts',
  });

type FormData = z.infer<typeof schema>;

type RegisterResponse =
  | { status: 'ACTIVE'; user: SessionUser }
  | { status: 'PENDING_APPROVAL'; email: string; message: string };

function UserIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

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
    setValue,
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

  if (pendingInfo) {
    return (
      <AuthCard
        title="Account created"
        subtitle="Awaiting administrator approval"
        maxWidth="max-w-[460px]"
      >
        <div className="flex flex-col items-center text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-status-pending-bg px-3 py-1 text-xs font-medium text-status-pending-fg">
            Pending approval
          </span>
          <p className="mt-4 text-sm text-ink-900">{pendingInfo.message}</p>
          <p className="mt-2 text-xs text-ink-600">
            Registered email: <strong>{pendingInfo.email}</strong>
          </p>
          <Link
            href="/sign-in"
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-navy-900 px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-navy-700 sm:text-base"
          >
            <span>Go to sign in</span>
            <ArrowRightIcon />
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create account"
      subtitle={
        orgName
          ? `Register for ${orgName} clinic access`
          : 'Register for MediPass clinic access'
      }
      maxWidth="max-w-[480px]"
      footer={
        <p>
          Already have an account?{' '}
          <Link href="/sign-in" className="font-semibold text-teal-accent hover:underline">
            Sign in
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

        <div
          role="radiogroup"
          aria-label="Account type"
          className="grid grid-cols-2 gap-1 rounded-xl bg-surface-1 p-1.5"
        >
          <button
            type="button"
            role="radio"
            aria-checked={accountType === 'MEMBER'}
            onClick={() => setValue('accountType', 'MEMBER', { shouldValidate: true })}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs transition-all sm:gap-2 sm:px-3 sm:text-sm ${
              accountType === 'MEMBER'
                ? 'bg-surface-0 font-semibold text-navy-900 shadow-sm'
                : 'font-medium text-ink-600 hover:text-navy-900'
            }`}
          >
            <UserIcon />
            <span>Member</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={accountType === 'ADMIN'}
            onClick={() => setValue('accountType', 'ADMIN', { shouldValidate: true })}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs transition-all sm:gap-2 sm:px-3 sm:text-sm ${
              accountType === 'ADMIN'
                ? 'bg-surface-0 font-semibold text-navy-900 shadow-sm'
                : 'font-medium text-ink-600 hover:text-navy-900'
            }`}
          >
            <ShieldIcon />
            <span>Administrator</span>
          </button>
        </div>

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
              placeholder="••••••••••••"
              uiSize="lg"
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
              placeholder="Jane"
              uiSize="lg"
              invalid={!!errors.firstName}
              {...register('firstName')}
            />
          </Field>
          <Field label="Last name" htmlFor="su-last" error={errors.lastName?.message}>
            <TextInput
              id="su-last"
              autoComplete="family-name"
              placeholder="Doe"
              uiSize="lg"
              invalid={!!errors.lastName}
              {...register('lastName')}
            />
          </Field>
        </div>

        <Field label="Email address" htmlFor="su-email" error={errors.email?.message}>
          <TextInput
            id="su-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.org"
            uiSize="lg"
            invalid={!!errors.email}
            {...register('email')}
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="su-category" error={errors.category?.message}>
            <Select
              id="su-category"
              uiSize="lg"
              invalid={!!errors.category}
              {...register('category')}
            >
              <option value="STUDENT">Student</option>
              <option value="CONTRACT_STAFF">Contract staff</option>
              <option value="EMPLOYEE">Employee</option>
              <option value="OTHER">Other</option>
            </Select>
          </Field>
          <Field
            label="Member reference"
            htmlFor="su-ref"
            error={errors.memberReference?.message}
          >
            <TextInput
              id="su-ref"
              placeholder="Optional (e.g. STD-10023)"
              uiSize="lg"
              invalid={!!errors.memberReference}
              {...register('memberReference')}
            />
          </Field>
        </div>

        <Field
          label="Password"
          htmlFor="su-password"
          error={errors.password?.message}
          hint={
            accountType === 'ADMIN'
              ? 'At least 10 characters with upper case, lower case, digit and symbol.'
              : 'Exactly 6 characters with upper case, lower case, digit and symbol.'
          }
        >
          <TextInput
            id="su-password"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••••••"
            uiSize="lg"
            invalid={!!errors.password}
            {...register('password')}
          />
        </Field>

        <Field label="Confirm password" htmlFor="su-confirm" error={errors.confirm?.message}>
          <TextInput
            id="su-confirm"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••••••"
            uiSize="lg"
            invalid={!!errors.confirm}
            {...register('confirm')}
          />
        </Field>

        <Button
          type="submit"
          loading={isSubmitting}
          className="mt-2 w-full rounded-full py-3.5 text-sm font-semibold sm:text-base"
        >
          <span>Create account</span>
          {!isSubmitting && <ArrowRightIcon />}
        </Button>
      </form>
    </AuthCard>
  );
}
