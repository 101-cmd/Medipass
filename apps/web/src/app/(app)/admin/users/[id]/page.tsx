'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, ErrorState, Loading, PageHeader } from '@/components/ui';
import { Dialog } from '@/components/dialog';
import { Field, Select, TextArea, TextInput } from '@/components/form-fields';
import { RoleLabelsBadge } from '@/components/role-badge';
import { RequireRole } from '@/components/require-role';
import { formatDateTime, CATEGORY_LABELS } from '@/lib/format';
import { useToast } from '@/components/toast';
import type { UserRecord } from '@/types';

function UserDetailInner() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [user, setUser] = useState<UserRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [role, setRole] = useState('');
  const [category, setCategory] = useState('');
  const [memberReference, setMemberReference] = useState('');
  const [resending, setResending] = useState(false);
  const [activationInfo, setActivationInfo] = useState<{
    activationUrl: string;
    emailDelivered: boolean;
  } | null>(null);
  const { toast } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api<UserRecord>(`/admin/users/${id}`)
      .then((u) => {
        setUser(u);
        setRole(u.role);
        setCategory(u.category);
        setMemberReference(u.memberReference ?? '');
      })
      .then(() => setError(null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const updated = await api<UserRecord>(`/admin/users/${id}`, {
        method: 'PATCH',
        body: {
          role,
          category,
          ...(memberReference !== (user?.memberReference ?? '') ? { memberReference } : {}),
        },
      });
      setUser(updated);
      toast('success', 'User updated.');
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Unable to update the user');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async () => {
    const next = user?.isActive ? 'DEACTIVATE' : 'ACTIVATE';
    try {
      const updated = await api<UserRecord>(`/admin/users/${id}`, {
        method: 'PATCH',
        body: { statusAction: next },
      });
      setUser(updated);
      toast(
        'success',
        user?.accountStatus === 'PENDING_APPROVAL'
          ? 'Account approved and activated.'
          : `Account ${updated.isActive ? 'activated' : 'deactivated'}.`,
      );
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Unable to change the account state');
    }
  };

  const rejectPending = async () => {
    setRejecting(true);
    try {
      await api(`/admin/users/${id}/reject`, { method: 'DELETE' });
      toast('success', 'Pending registration rejected.');
      router.push('/admin/users');
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Unable to reject registration');
    } finally {
      setRejecting(false);
    }
  };

  const resendActivation = async () => {
    setResending(true);
    try {
      const res = await api<{
        user: UserRecord;
        activationUrl: string;
        emailDelivered: boolean;
      }>(`/admin/users/${id}/resend-activation`, { method: 'POST' });
      setUser(res.user);
      setActivationInfo({
        activationUrl: res.activationUrl,
        emailDelivered: res.emailDelivered,
      });
      toast('success', 'New activation link issued.');
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Unable to resend activation link');
    } finally {
      setResending(false);
    }
  };

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} retry={load} />;
  if (!user) return null;

  return (
    <>
      <PageHeader
        title={`${user.firstName} ${user.lastName}`}
        description={user.email}
        actions={
          <div className="flex flex-wrap gap-2">
            {user.accountStatus === 'PENDING_APPROVAL' ? (
              <>
                <Button onClick={toggleStatus}>Approve account</Button>
                <Button variant="danger" loading={rejecting} onClick={rejectPending}>
                  Reject registration
                </Button>
              </>
            ) : (
              <>
                {user.hasPassword === false && user.isActive && (
                  <Button variant="secondary" loading={resending} onClick={resendActivation}>
                    Resend activation link
                  </Button>
                )}
                <Button variant={user.isActive ? 'danger' : 'secondary'} onClick={toggleStatus}>
                  {user.isActive ? 'Deactivate account' : 'Activate account'}
                </Button>
              </>
            )}
          </div>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Account">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">Role</dt>
              <dd className="mt-1">
                <RoleLabelsBadge role={user.role} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">Status</dt>
              <dd className="mt-1 text-sm text-ink-900">
                {user.accountStatus === 'PENDING_APPROVAL'
                  ? 'Awaiting approval'
                  : user.isActive
                    ? 'Active'
                    : 'Deactivated'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                Member reference
              </dt>
              <dd className="mt-1 text-sm text-ink-900">{user.memberReference ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                Password set
              </dt>
              <dd className="mt-1 text-sm text-ink-900">
                {user.hasPassword === false
                  ? 'Activation pending'
                  : user.mustChangePassword
                    ? 'Change required on sign-in'
                    : 'Set'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                Last sign-in
              </dt>
              <dd className="mt-1 text-sm text-ink-900">{formatDateTime(user.lastLoginAt)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                Created
              </dt>
              <dd className="mt-1 text-sm text-ink-900">{formatDateTime(user.createdAt)}</dd>
            </div>
          </dl>
        </Card>

        <Card title="Manage">
          <p className="text-sm text-ink-600">
            Role and category changes take effect immediately and are recorded in the audit
            log.
          </p>
          <form
            className="mt-4 flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label="Role" htmlFor="role">
              <Select id="role" value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="REQUESTER">Member</option>
                <option value="APPROVER">Approving officer</option>
                <option value="CLINIC">Clinic personnel</option>
                <option value="ADMIN">Administrator</option>
              </Select>
            </Field>
            <Field label="Category" htmlFor="category">
              <Select id="category" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="STUDENT">Student</option>
                <option value="CONTRACT_STAFF">Contract staff</option>
                <option value="EMPLOYEE">Employee</option>
                <option value="OTHER">Other</option>
              </Select>
            </Field>
            <Field label="Member reference" htmlFor="memberReference">
              <TextInput
                id="memberReference"
                value={memberReference}
                onChange={(e) => setMemberReference(e.target.value)}
              />
            </Field>
            <div className="flex justify-end">
              <Button type="submit" loading={saving}>
                Save changes
              </Button>
            </div>
          </form>
        </Card>
      </div>
      <p className="mt-6">
        <Link href="/admin/users" className="text-sm font-medium text-teal-accent hover:underline">
          ← Back to users
        </Link>
      </p>

      <Dialog
        open={!!activationInfo}
        onClose={() => setActivationInfo(null)}
        title="Activation link re-issued"
        footer={
          <Button variant="secondary" onClick={() => setActivationInfo(null)}>
            Done
          </Button>
        }
      >
        {activationInfo && (
          <>
            <p className="text-sm text-ink-600">
              {activationInfo.emailDelivered
                ? 'A new activation email was sent. Previous unused activation links for this user are now invalidated.'
                : 'Email delivery was skipped or unavailable (mock/unconfigured SMTP). Previous unused activation links are now invalidated. Copy this one-time link:'}
            </p>
            <TextArea
              readOnly
              aria-label="New activation link"
              value={activationInfo.activationUrl}
              className="mt-2 min-h-20 text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
          </>
        )}
      </Dialog>
    </>
  );
}

export default function AdminUserDetailPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <UserDetailInner />
    </RequireRole>
  );
}
