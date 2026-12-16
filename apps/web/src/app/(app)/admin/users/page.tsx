'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, DataTable, EmptyState, ErrorState, Loading, Pagination, PageHeader } from '@/components/ui';
import { Dialog } from '@/components/dialog';
import { Field, Select, TextInput, TextArea } from '@/components/form-fields';
import { RoleLabelsBadge } from '@/components/role-badge';
import { RequireRole } from '@/components/require-role';
import { formatDateTime } from '@/lib/format';
import { useToast } from '@/components/toast';
import type { Paginated, UserRecord } from '@/types';

interface CreateUserResult {
  user: UserRecord;
  activationUrl: string;
  emailDelivered?: boolean;
}

function UsersInner() {
  const [data, setData] = useState<Paginated<UserRecord> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [created, setCreated] = useState<CreateUserResult | null>(null);
  const [creating, setCreating] = useState(false);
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

  useEffect(() => {
    load();
  }, [load]);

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

  return (
    <>
      <PageHeader
        title="Users"
        description="Accounts, roles and activation state."
        actions={<Button onClick={() => setCreateOpen(true)}>Create user</Button>}
      />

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
        <div className="w-full sm:max-w-40">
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
            {data.items.map((u) => (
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
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      u.isActive
                        ? 'bg-status-approved-bg text-status-approved-fg'
                        : 'bg-status-expired-bg text-status-expired-fg'
                    }`}
                  >
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
                    {u.isActive ? 'Active' : 'Deactivated'}
                  </span>
                </td>
                <td className="hidden whitespace-nowrap px-3 py-3 text-ink-600 md:table-cell">
                  {formatDateTime(u.lastLoginAt)}
                </td>
                <td className="px-3 py-3 text-right">
                  <Link
                    href={`/admin/users/${u.id}`}
                    className="font-medium text-teal-accent hover:underline"
                  >
                    Manage
                  </Link>
                </td>
              </tr>
            ))}
          </DataTable>
          <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
        </Card>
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
      <UsersInner />
    </RequireRole>
  );
}
