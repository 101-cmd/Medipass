'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Card, DataTable, EmptyState, ErrorState, Loading, Pagination, PageHeader } from '@/components/ui';
import { Field, TextInput } from '@/components/form-fields';
import { formatDateTime, CATEGORY_LABELS } from '@/lib/format';
import type { Paginated } from '@/types';

interface QueueItem {
  id: string;
  referenceNumber: string;
  purpose: string;
  status: string;
  submittedAt: string;
  requester: {
    id: string;
    name: string;
    email: string;
    category: string;
    memberReference: string | null;
  };
}

function ApprovalQueue() {
  const params = useSearchParams();
  const [data, setData] = useState<Paginated<QueueItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const qs = new URLSearchParams({ page: String(page), limit: '10' });
    if (search.trim()) qs.set('search', search.trim());
    api<Paginated<QueueItem>>(`/approvals?${qs}`)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, search]);

  useEffect(() => {
    load();
  }, [load]);

  const initialFilter = params.get('status');

  return (
    <>
      <PageHeader
        title="Approval queue"
        description="Pending clinic access requests awaiting a decision."
      />
      <div className="mb-4 w-full sm:max-w-72">
        <Field label="Search" htmlFor="queue-search">
          <TextInput
            id="queue-search"
            type="search"
            placeholder="Reference or purpose"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </Field>
      </div>

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={load} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title={initialFilter ? 'No matching requests' : 'The queue is empty'}
          description="New requests from members will appear here for review."
        />
      ) : (
        <Card>
          <DataTable
            ariaLabel="Pending requests awaiting approval"
            columns={[
              { key: 'ref', label: 'Reference' },
              { key: 'requester', label: 'Requester' },
              { key: 'purpose', label: 'Purpose' },
              { key: 'submitted', label: 'Submitted' },
              { key: 'action', label: '', className: 'text-right' },
            ]}
          >
            {data.items.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0 hover:bg-surface-1">
                <td className="px-3 py-3 font-medium text-navy-900">{r.referenceNumber}</td>
                <td className="px-3 py-3">
                  <p className="text-ink-900">{r.requester.name}</p>
                  <p className="text-xs text-ink-600">
                    {CATEGORY_LABELS[r.requester.category] ?? r.requester.category}
                    {r.requester.memberReference ? ` · ${r.requester.memberReference}` : ''}
                  </p>
                </td>
                <td className="max-w-56 truncate px-3 py-3 text-ink-900">{r.purpose}</td>
                <td className="whitespace-nowrap px-3 py-3 text-ink-600">
                  {formatDateTime(r.submittedAt)}
                </td>
                <td className="px-3 py-3 text-right">
                  <Link
                    href={`/approvals/${r.id}`}
                    className="rounded-md border border-line px-3 py-1.5 text-sm font-medium text-navy-900 hover:bg-surface-1"
                  >
                    Review
                  </Link>
                </td>
              </tr>
            ))}
          </DataTable>
          <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
        </Card>
      )}
    </>
  );
}

export default function ApprovalsPage() {
  return <ApprovalQueue />;
}
