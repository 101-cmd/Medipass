'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, DataTable, EmptyState, ErrorState, Loading, Pagination, PageHeader } from '@/components/ui';
import { Dialog } from '@/components/dialog';
import { Field, Select, TextInput, TextArea } from '@/components/form-fields';
import { RoleLabelsBadge } from '@/components/role-badge';
import { RequireRole } from '@/components/require-role';
import { CATEGORY_LABELS, formatDateTime } from '@/lib/format';
import { useToast } from '@/components/toast';
import type { AllowedEmailItem, Paginated, UserRecord } from '@/types';

interface CreateUserResult {
  user: UserRecord;
  activationUrl: string;
  emailDelivered?: boolean;
}

interface AllowlistAddResult {
  added: string[];
  approvedPending: string[];
  skipped: { email: string; reason: string }[];
}

function userStatusMeta(u: UserRecord) {
  if (u.accountStatus === 'PENDING_APPROVAL') {
    return {
      label: 'Awaiting approval',
      tone: 'bg-status-pending-bg text-status-pending-fg',
    };
  }
  if (u.isActive) {
    return {
      label: 'Active',
      tone: 'bg-status-approved-bg text-status-approved-fg',
    };
  }
  return {
    label: 'Deactivated',
    tone: 'bg-status-expired-bg text-status-expired-fg',
  };
}

function UsersInner() {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get('status') ?? '';
  const initialTab = searchParams.get('tab') === 'allowlist' ? 'allowlist' : 'accounts';

  const [tab, setTab] = useState<'accounts' | 'allowlist'>(initialTab);
  const [data, setData] = useState<Paginated<UserRecord> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [createOpen, setCreateOpen] = useState(false);
  const [created, setCreated] = useState<CreateUserResult | null>(null);
  const [creating, setCreating] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  // Allowlist state
  const [allowData, setAllowData] = useState<Paginated<AllowedEmailItem> | null>(null);
  const [allowError, setAllowError] = useState<string | null>(null);
  const [allowLoading, setAllowLoading] = useState(false);
  const [allowPage, setAllowPage] = useState(1);
  const [allowSearch, setAllowSearch] = useState('');
  const [allowStatus, setAllowStatus] = useState('');
  const [allowOpen, setAllowOpen] = useState(false);
  const [allowing, setAllowing] = useState(false);
  const [allowForm, setAllowForm] = useState({
    emailsText: '',
    role: 'REQUESTER',
    category: 'STUDENT',
    memberReference: '',
  });
  const [allowFormError, setAllowFormError] = useState<string | null>(null);

  const { toast } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    const qs = new URLSearchParams({ page: String(page), limit: '10' });
    if (search.trim()) qs.set('search', search.trim());
    if (role) qs.set('role', role);
    if (status) qs.set('status', status);
    api<Paginated<UserRecord>>(`/admin/users?${qs}`)
      .then(setData)
      .then(() => setError(null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, search, role, status]);

  const loadAllowlist = useCallback(() => {
    setAllowLoading(true);
    const qs = new URLSearchParams({ page: String(allowPage), limit: '10' });
    if (allowSearch.trim()) qs.set('search', allowSearch.trim());
    if (allowStatus) qs.set('status', allowStatus);
    api<Paginated<AllowedEmailItem>>(`/admin/allowlist?${qs}`)
      .then(setAllowData)
      .then(() => setAllowError(null))
      .catch((e) => setAllowError(e.message))
      .finally(() => setAllowLoading(false));
  }, [allowPage, allowSearch, allowStatus]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (tab === 'allowlist') {
      loadAllowlist();
    }
  }, [tab, loadAllowlist]);

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    role: 'REQUESTER',
    category: 'STUDENT',
    memberReference: '',
  });
  const [formError, setFormError] = useState<string | null>(null);

  const createUser = async () => {
    setFormError(null);
    if (form.firstName.length < 1 || form.lastName.length < 1) {
      setFormError('First and last name are required.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) {
      setFormError('Enter a valid email address.');
      return;
    }
    setCreating(true);
    try {
      const res = await api<CreateUserResult>('/admin/users', {
        method: 'POST',
        body: { ...form, memberReference: form.memberReference || undefined },
      });
      setCreated(res);
      setCreateOpen(false);
      load();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Unable to create the user.');
    } finally {
      setCreating(false);
    }
  };

  const quickApprove = async (userId: string) => {
    setApprovingId(userId);
    try {
      await api<UserRecord>(`/admin/users/${userId}`, {
        method: 'PATCH',
        body: { statusAction: 'ACTIVATE' },
      });
      toast('success', 'Account approved and activated.');
      load();
      if (tab === 'allowlist') loadAllowlist();
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Unable to approve account');
    } finally {
      setApprovingId(null);
    }
  };

  const submitAllowlist = async () => {
    setAllowFormError(null);
    const parsed = allowForm.emailsText
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (parsed.length === 0) {
      setAllowFormError('Enter at least one email address.');
      return;
    }
    const invalid = parsed.find((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (invalid) {
      setAllowFormError(`Invalid email address: ${invalid}`);
      return;
    }
    setAllowing(true);
    try {
      const res = await api<AllowlistAddResult>('/admin/allowlist', {
        method: 'POST',
        body: {
          emails: parsed,
          role: allowForm.role,
          category: allowForm.category,
          memberReference:
            parsed.length === 1 && allowForm.memberReference.trim()
              ? allowForm.memberReference.trim()
              : undefined,
        },
      });
      const parts: string[] = [];
      if (res.added.length > 0) parts.push(`${res.added.length} authorized`);
      if (res.approvedPending.length > 0) {
        parts.push(`${res.approvedPending.length} pending account(s) approved`);
      }
      if (res.skipped.length > 0) parts.push(`${res.skipped.length} skipped`);
      toast('success', parts.join(' · ') || 'Updated authorized list.');
      setAllowOpen(false);
      setAllowForm({ emailsText: '', role: 'REQUESTER', category: 'STUDENT', memberReference: '' });
      loadAllowlist();
      load();
    } catch (e) {
      setAllowFormError(e instanceof ApiError ? e.message : 'Unable to add authorized email(s).');
    } finally {
      setAllowing(false);
    }
  };

  const removeAllowed = async (id: string) => {
    try {
      await api(`/admin/allowlist/${id}`, { method: 'DELETE' });
      toast('success', 'Removed from authorized list.');
      loadAllowlist();
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Unable to remove entry');
    }
  };

  return (
    <>
      <PageHeader
        title="Users"
        description="Accounts, pending sign-ups, roles, and authorized emails."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setAllowOpen(true)}>
              Add authorized emails
            </Button>
            <Button onClick={() => setCreateOpen(true)}>Create user</Button>
          </div>
        }
      />

      <div className="mb-5 flex gap-2 border-b border-line">
        <button
          type="button"
          onClick={() => setTab('accounts')}
          className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
            tab === 'accounts'
              ? 'border-navy-900 text-navy-900'
              : 'border-transparent text-ink-600 hover:text-navy-900'
          }`}
        >
          Accounts
        </button>
        <button
          type="button"
          onClick={() => setTab('allowlist')}
          className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
            tab === 'allowlist'
              ? 'border-navy-900 text-navy-900'
              : 'border-transparent text-ink-600 hover:text-navy-900'
          }`}
        >
          Authorized emails
        </button>
      </div>

      {tab === 'accounts' ? (
        <>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row">
            <div className="w-full sm:max-w-64">
              <Field label="Search" htmlFor="users-search">
                <TextInput
                  id="users-search"
                  type="search"
                  placeholder="Name, email or reference"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </Field>
            </div>
            <div className="w-full sm:max-w-44">
              <Field label="Role" htmlFor="users-role">
                <Select
                  id="users-role"
                  value={role}
                  onChange={(e) => {
                    setRole(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All roles</option>
                  <option value="REQUESTER">Member</option>
                  <option value="APPROVER">Approving officer</option>
                  <option value="CLINIC">Clinic personnel</option>
                  <option value="ADMIN">Administrator</option>
                </Select>
              </Field>
            </div>
            <div className="w-full sm:max-w-48">
              <Field label="Status" htmlFor="users-status">
                <Select
                  id="users-status"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All</option>
                  <option value="pending">Awaiting approval</option>
                  <option value="active">Active</option>
                  <option value="inactive">Deactivated</option>
                </Select>
              </Field>
            </div>
          </div>

          {loading ? (
            <Loading />
          ) : error ? (
            <ErrorState message={error} retry={load} />
          ) : !data || data.items.length === 0 ? (
            <EmptyState title="No users found" description="Try different filters." />
          ) : (
            <Card>
              <DataTable
                ariaLabel="User accounts"
                columns={[
                  { key: 'name', label: 'Name' },
                  { key: 'email', label: 'Email' },
                  { key: 'role', label: 'Role' },
                  { key: 'status', label: 'Status' },
                  { key: 'lastLogin', label: 'Last sign-in', hideOnMobile: true },
                  { key: 'action', label: '', className: 'text-right' },
                ]}
              >
                {data.items.map((u) => {
                  const badge = userStatusMeta(u);
                  return (
                    <tr key={u.id} className="border-b border-line last:border-0 hover:bg-surface-1">
                      <td className="px-3 py-3 font-medium text-navy-900">
                        {u.firstName} {u.lastName}
                      </td>
                      <td className="px-3 py-3 text-ink-900">{u.email}</td>
                      <td className="px-3 py-3">
                        <RoleLabelsBadge role={u.role} />
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.tone}`}
                        >
                          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                          {badge.label}
                        </span>
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-3 text-ink-600 md:table-cell">
                        {formatDateTime(u.lastLoginAt)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-3">
                          {u.accountStatus === 'PENDING_APPROVAL' && (
                            <Button
                              className="px-2.5 py-1 text-xs"
                              loading={approvingId === u.id}
                              onClick={() => void quickApprove(u.id)}
                            >
                              Approve
                            </Button>
                          )}
                          <Link
                            href={`/admin/users/${u.id}`}
                            className="font-medium text-teal-accent hover:underline"
                          >
                            Manage
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </DataTable>
              <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
            </Card>
          )}
        </>
      ) : (
        <>
          <p className="mb-4 text-sm text-ink-600">
            Emails added here can register and sign in immediately with the assigned role. Adding an
            email that already signed up automatically approves their awaiting account.
          </p>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row">
            <div className="w-full sm:max-w-64">
              <Field label="Search email" htmlFor="allow-search">
                <TextInput
                  id="allow-search"
                  type="search"
                  placeholder="name@example.org"
                  value={allowSearch}
                  onChange={(e) => {
                    setAllowSearch(e.target.value);
                    setAllowPage(1);
                  }}
                />
              </Field>
            </div>
            <div className="w-full sm:max-w-48">
              <Field label="Status" htmlFor="allow-status">
                <Select
                  id="allow-status"
                  value={allowStatus}
                  onChange={(e) => {
                    setAllowStatus(e.target.value);
                    setAllowPage(1);
                  }}
                >
                  <option value="">All</option>
                  <option value="pending">Awaiting sign-up</option>
                  <option value="claimed">Registered</option>
                </Select>
              </Field>
            </div>
          </div>

          {allowLoading ? (
            <Loading />
          ) : allowError ? (
            <ErrorState message={allowError} retry={loadAllowlist} />
          ) : !allowData || allowData.items.length === 0 ? (
            <EmptyState
              title="No authorized emails"
              description="Add one or more emails to pre-authorize sign-ups or approve pending accounts."
            />
          ) : (
            <Card>
              <DataTable
                ariaLabel="Authorized emails"
                columns={[
                  { key: 'email', label: 'Email' },
                  { key: 'role', label: 'Granted role' },
                  { key: 'category', label: 'Category', hideOnMobile: true },
                  { key: 'status', label: 'Status' },
                  { key: 'addedBy', label: 'Added by', hideOnMobile: true },
                  { key: 'action', label: '', className: 'text-right' },
                ]}
              >
                {allowData.items.map((item) => (
                  <tr key={item.id} className="border-b border-line last:border-0 hover:bg-surface-1">
                    <td className="px-3 py-3 font-medium text-navy-900">{item.email}</td>
                    <td className="px-3 py-3">
                      <RoleLabelsBadge role={item.role} />
                    </td>
                    <td className="hidden px-3 py-3 text-ink-600 md:table-cell">
                      {CATEGORY_LABELS[item.category] ?? item.category}
                    </td>
                    <td className="px-3 py-3">
                      {item.claimedAt ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-status-approved-bg px-2.5 py-0.5 text-xs font-medium text-status-approved-fg">
                          Registered
                          {item.claimedByUser ? ` · ${item.claimedByUser.name}` : ''}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-status-pending-bg px-2.5 py-0.5 text-xs font-medium text-status-pending-fg">
                          Awaiting sign-up
                        </span>
                      )}
                    </td>
                    <td className="hidden px-3 py-3 text-ink-600 md:table-cell">
                      {item.addedBy ?? '—'}
                    </td>
                    <td className="px-3 py-3 text-right">
                      {item.claimedByUser ? (
                        <Link
                          href={`/admin/users/${item.claimedByUser.id}`}
                          className="font-medium text-teal-accent hover:underline"
                        >
                          View user
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void removeAllowed(item.id)}
                          className="text-sm font-medium text-red-700 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </DataTable>
              <Pagination
                page={allowData.page}
                pages={allowData.pages}
                total={allowData.total}
                onPage={setAllowPage}
              />
            </Card>
          )}
        </>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a user"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={createUser} loading={creating}>
              Create and send activation link
            </Button>
          </>
        }
      >
        {formError && (
          <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
            {formError}
          </p>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="First name" htmlFor="cu-first">
            <TextInput id="cu-first" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
          </Field>
          <Field label="Last name" htmlFor="cu-last">
            <TextInput id="cu-last" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Email" htmlFor="cu-email" hint="The activation link is sent here.">
              <TextInput id="cu-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
          </div>
          <Field label="Role" htmlFor="cu-role">
            <Select id="cu-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="REQUESTER">Member</option>
              <option value="APPROVER">Approving officer</option>
              <option value="CLINIC">Clinic personnel</option>
              <option value="ADMIN">Administrator</option>
            </Select>
          </Field>
          <Field label="Category" htmlFor="cu-category">
            <Select id="cu-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="STUDENT">Student</option>
              <option value="CONTRACT_STAFF">Contract staff</option>
              <option value="EMPLOYEE">Employee</option>
              <option value="OTHER">Other</option>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Member reference (optional)" htmlFor="cu-ref">
              <TextInput id="cu-ref" placeholder="e.g. STD-10023" value={form.memberReference} onChange={(e) => setForm({ ...form, memberReference: e.target.value })} />
            </Field>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={allowOpen}
        onClose={() => setAllowOpen(false)}
        title="Add authorized emails"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAllowOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submitAllowlist} loading={allowing}>
              Authorize email(s)
            </Button>
          </>
        }
      >
        {allowFormError && (
          <p role="alert" className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
            {allowFormError}
          </p>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field
              label="Email address(es)"
              htmlFor="al-emails"
              hint="Enter one email or paste multiple separated by commas or new lines. Matching pending accounts will be approved immediately."
            >
              <TextArea
                id="al-emails"
                rows={4}
                placeholder={'student1@example.org\nstudent2@example.org'}
                value={allowForm.emailsText}
                onChange={(e) => setAllowForm({ ...allowForm, emailsText: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Granted role" htmlFor="al-role">
            <Select id="al-role" value={allowForm.role} onChange={(e) => setAllowForm({ ...allowForm, role: e.target.value })}>
              <option value="REQUESTER">Member</option>
              <option value="APPROVER">Approving officer</option>
              <option value="CLINIC">Clinic personnel</option>
              <option value="ADMIN">Administrator</option>
            </Select>
          </Field>
          <Field label="Default category" htmlFor="al-category">
            <Select id="al-category" value={allowForm.category} onChange={(e) => setAllowForm({ ...allowForm, category: e.target.value })}>
              <option value="STUDENT">Student</option>
              <option value="CONTRACT_STAFF">Contract staff</option>
              <option value="EMPLOYEE">Employee</option>
              <option value="OTHER">Other</option>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Member reference (optional, single email only)" htmlFor="al-ref">
              <TextInput
                id="al-ref"
                placeholder="e.g. STD-10023"
                value={allowForm.memberReference}
                onChange={(e) => setAllowForm({ ...allowForm, memberReference: e.target.value })}
              />
            </Field>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={!!created}
        onClose={() => setCreated(null)}
        title="User created"
        footer={
          <Button variant="secondary" onClick={() => setCreated(null)}>
            Done
          </Button>
        }
      >
        {created && (
          <>
            <p>
              <strong>
                {created.user.firstName} {created.user.lastName}
              </strong>{' '}
              ({created.user.email}) was created without a password.
            </p>
            <p className="mt-2 text-sm text-ink-600">
              {created.emailDelivered
                ? 'An activation email was sent.'
                : 'Email delivery was skipped or unavailable (mock/unconfigured SMTP).'} You can
              also copy this one-time activation link and hand it over securely:
            </p>
            <TextArea
              readOnly
              aria-label="Activation link"
              value={created.activationUrl}
              className="mt-2 min-h-20 text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
          </>
        )}
      </Dialog>
    </>
  );
}

export default function AdminUsersPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <Suspense>
        <UsersInner />
      </Suspense>
    </RequireRole>
  );
}
