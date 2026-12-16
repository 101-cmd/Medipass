'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Card, DataTable, EmptyState, ErrorState, Loading, Pagination, PageHeader } from '@/components/ui';
import { StatusBadge } from '@/components/status-badge';
import { Field, Select, TextInput } from '@/components/form-fields';
import { RequireRole } from '@/components/require-role';
import { formatDateTime } from '@/lib/format';
import type { Paginated, RequestSummary } from '@/types';

const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CHECKED_IN', 'COMPLETED', 'EXPIRED', 'REVOKED'];
const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pending', APPROVED: 'Approved', REJECTED: 'Rejected', CHECKED_IN: 'Checked in',
  COMPLETED: 'Completed', EXPIRED: 'Expired', REVOKED: 'Revoked',
};

function AdminRequestsInner() {
  const params = useSearchParams();
  const [data, setData] = useState<Paginated<RequestSummary> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [search, setSearch] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const qs = new URLSearchParams({ page: String(page), limit: '10' });
    if (status) qs.set('status', status);
    if (search.trim()) qs.set('search', search.trim());
    api<Paginated<RequestSummary>>(`/admin/requests?${qs}`)
      .then(setData)
      .then(() => setError(null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, status, search]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader
        title="Requests overview"
        description="All clinic access requests across the organization."
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="w-full sm:max-w-44">
          <Field label="Status" htmlFor="ar-status">
            <Select id="ar-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="w-full sm:max-w-72">
          <Field label="Search" htmlFor="ar-search">
            <TextInput id="ar-search" type="search" placeholder="Reference or purpose" value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </Field>
        </div>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={load} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState title="No requests found" description="Try different filters." />
      ) : (
        <Card>
          <DataTable
            ariaLabel="All requests"
            columns={[
              { key: 'ref', label: 'Reference' },
              { key: 'requester', label: 'Requester' },
              { key: 'purpose', label: 'Purpose' },
              { key: 'submitted', label: 'Submitted' },
              { key: 'status', label: 'Status' },
            ]}
          >
            {data.items.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0 hover:bg-surface-1">
                <td className="px-3 py-3 font-medium text-navy-900">{r.referenceNumber}</td>
                <td className="px-3 py-3 text-ink-900">{r.requester.name}</td>
                <td className="max-w-56 truncate px-3 py-3 text-ink-900">{r.purpose}</td>
                <td className="whitespace-nowrap px-3 py-3 text-ink-600">{formatDateTime(r.submittedAt)}</td>
                <td className="px-3 py-3"><StatusBadge status={r.status} /></td>
              </tr>
            ))}
          </DataTable>
          <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
        </Card>
      )}
    </>
  );
}

export default function AdminRequestsPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <Suspense>
        <AdminRequestsInner />
      </Suspense>
    </RequireRole>
  );
}
