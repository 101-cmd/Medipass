'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, ErrorState, Loading, PageHeader } from '@/components/ui';
import { Field, TextInput } from '@/components/form-fields';
import { ROLE_LABELS, CATEGORY_LABELS, formatDateTime } from '@/lib/format';
import { useToast } from '@/components/toast';
import { useSession } from '@/hooks/use-session';
import type { UserRecord } from '@/types';

const profileSchema = z.object({
  firstName: z.string().min(1, 'First name is required').max(50),
  lastName: z.string().min(1, 'Last name is required').max(50),
});

const buildPasswordSchema = (isAdmin: boolean) =>
  z
    .object({
      currentPassword: z.string().min(1, 'Enter your current password'),
      newPassword: (isAdmin
        ? z.string().min(10, 'At least 10 characters')
        : z.string().length(6, 'Must be exactly 6 characters')
      )
        .regex(/[A-Z]/, 'Include an upper case letter')
        .regex(/[a-z]/, 'Include a lower case letter')
        .regex(/[0-9]/, 'Include a digit')
        .regex(/[^A-Za-z0-9]/, 'Include a symbol'),
      confirm: z.string(),
    })
    .refine((d) => d.newPassword === d.confirm, {
      path: ['confirm'],
      message: 'Passwords do not match',
    });

export default function ProfilePage() {
  const [profile, setProfile] = useState<UserRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();
  const { user: sessionUser, refresh: refreshSession } = useSession();
  const isAdmin = sessionUser?.role === 'ADMIN';

  const profileForm = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
  });
  const passwordForm = useForm<z.infer<ReturnType<typeof buildPasswordSchema>>>({
    resolver: zodResolver(buildPasswordSchema(isAdmin)),
  });

  useEffect(() => {
    api<UserRecord>('/users/me')
      .then((p) => {
        setProfile(p);
        profileForm.reset({ firstName: p.firstName, lastName: p.lastName });
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveProfile = profileForm.handleSubmit(async (data) => {
    try {
      const updated = await api<UserRecord>('/users/me', { method: 'PATCH', body: data });
      setProfile(updated);
      toast('success', 'Profile updated.');
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Unable to update profile');
    }
  });

  const changePassword = passwordForm.handleSubmit(async (data) => {
    try {
      await api('/users/me/change-password', {
        method: 'POST',
        body: { currentPassword: data.currentPassword, newPassword: data.newPassword },
      });
      await refreshSession();
      toast('success', 'Password changed.');
      passwordForm.reset();
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Unable to change password');
    }
  });

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;
  if (!profile) return null;

  return (
    <>
      <PageHeader title="Profile" description="Your account details and safe editable fields." />
      {sessionUser?.mustChangePassword && (
        <div
          role="alert"
          className="mb-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
        >
          You must change your password before accessing the rest of MediPass.
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <Card title="Account">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">Email</dt>
                <dd className="mt-1 text-sm text-ink-900">{profile.email}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">Role</dt>
                <dd className="mt-1 text-sm text-ink-900">{ROLE_LABELS[profile.role]}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                  Category
                </dt>
                <dd className="mt-1 text-sm text-ink-900">
                  {CATEGORY_LABELS[profile.category] ?? profile.category}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                  Member reference
                </dt>
                <dd className="mt-1 text-sm text-ink-900">{profile.memberReference ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                  Last sign-in
                </dt>
                <dd className="mt-1 text-sm text-ink-900">{formatDateTime(profile.lastLoginAt)}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                  Status
                </dt>
                <dd className="mt-1 text-sm text-ink-900">
                  {profile.isActive ? 'Active' : 'Deactivated'}
                </dd>
              </div>
            </dl>
          </Card>

          <Card title="Edit name">
            <form className="flex flex-col gap-4" onSubmit={saveProfile} noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  label="First name"
                  htmlFor="firstName"
                  error={profileForm.formState.errors.firstName?.message}
                >
                  <TextInput id="firstName" invalid={!!profileForm.formState.errors.firstName} {...profileForm.register('firstName')} />
                </Field>
                <Field
                  label="Last name"
                  htmlFor="lastName"
                  error={profileForm.formState.errors.lastName?.message}
                >
                  <TextInput id="lastName" invalid={!!profileForm.formState.errors.lastName} {...profileForm.register('lastName')} />
                </Field>
              </div>
              <div className="flex justify-end">
                <Button type="submit" loading={profileForm.formState.isSubmitting}>
                  Save changes
                </Button>
              </div>
            </form>
          </Card>
        </div>

        <Card title="Change password">
          <form className="flex flex-col gap-4" onSubmit={changePassword} noValidate>
            <Field
              label="Current password"
              htmlFor="currentPassword"
              error={passwordForm.formState.errors.currentPassword?.message}
            >
              <TextInput
                id="currentPassword"
                type="password"
                autoComplete="current-password"
                invalid={!!passwordForm.formState.errors.currentPassword}
                {...passwordForm.register('currentPassword')}
              />
            </Field>
            <Field
              label="New password"
              htmlFor="newPassword"
              error={passwordForm.formState.errors.newPassword?.message}
              hint={
                isAdmin
                  ? 'At least 10 characters with upper case, lower case, digit and symbol.'
                  : 'Exactly 6 characters with upper case, lower case, digit and symbol.'
              }
            >
              <TextInput
                id="newPassword"
                type="password"
                autoComplete="new-password"
                invalid={!!passwordForm.formState.errors.newPassword}
                {...passwordForm.register('newPassword')}
              />
            </Field>
            <Field
              label="Confirm new password"
              htmlFor="confirmNew"
              error={passwordForm.formState.errors.confirm?.message}
            >
              <TextInput
                id="confirmNew"
                type="password"
                autoComplete="new-password"
                invalid={!!passwordForm.formState.errors.confirm}
                {...passwordForm.register('confirm')}
              />
            </Field>
            <div className="flex justify-end">
              <Button type="submit" loading={passwordForm.formState.isSubmitting}>
                Change password
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}
