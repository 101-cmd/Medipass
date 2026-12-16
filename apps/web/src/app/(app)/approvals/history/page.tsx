'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Card, DataTable, EmptyState, ErrorState, Loading, Pagination, PageHeader } from '@/components/ui';
import { StatusBadge } from '@/components/status-badge';
import { formatDateTime } from '@/lib/format';
import type { Paginated } from '@/types';

interface DecisionItem {
  id: string;
  referenceNumber: string;
  status: string;
  decidedAt: string | null;
  decisionNote: string | null;
  requesterName: string;
  decidedByName: string | null;
}

export default function DecisionHistoryPage() {
  const [data, setData] = useState<Paginated<DecisionItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  const load = useCallback(() => {
    setLoading(true);
    api<Paginated<DecisionItem>>(`/approvals/history?page=${page}&limit=10`)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader
        title="Decision history"
        description="Requests that have received a decision, most recent first."
      />
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={load} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState title="No decisions yet" description="Decided requests will be listed here." />
      ) : (
        <Card>
          <DataTable
            ariaLabel="Decision history"
            columns={[
              { key: 'ref', label: 'Reference' },
              { key: 'requester', label: 'Requester' },
              { key: 'decided', label: 'Decided' },
              { key: 'by', label: 'By', hideOnMobile: true },
              { key: 'status', label: 'Status' },
              { key: 'action', label: '', className: 'text-right' },
            ]}
          >
            {data.items.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0 hover:bg-surface-1">
                <td className="px-3 py-3 font-medium text-navy-900">{r.referenceNumber}</td>
                <td className="px-3 py-3 text-ink-900">{r.requesterName}</td>
                <td className="whitespace-nowrap px-3 py-3 text-ink-600">
                  {formatDateTime(r.decidedAt)}
                </td>
                <td className="hidden px-3 py-3 text-ink-600 md:table-cell">
                  {r.decidedByName ?? '—'}
                </td>
                <td className="px-3 py-3">
                  <StatusBadge status={r.status} />
                </td>
                <td className="px-3 py-3 text-right">
                  <Link
                    href={`/approvals/${r.id}`}
                    className="font-medium text-teal-accent hover:underline"
                  >
                    View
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
