'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, DataTable, EmptyState, ErrorState, Loading, Pagination, PageHeader } from '@/components/ui';
import { StatusBadge } from '@/components/status-badge';
import { formatDateTime, CATEGORY_LABELS } from '@/lib/format';
import type { Paginated, VisitItem } from '@/types';

export default function ClinicHistoryPage() {
  const [data, setData] = useState<Paginated<VisitItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  const load = useCallback(() => {
    setLoading(true);
    api<Paginated<VisitItem>>(`/clinic/visits?filter=ALL&page=${page}&limit=10`)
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
        title="Clinic activity history"
        description="All check-ins recorded at this clinic."
      />
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={load} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState title="No recorded visits" description="Check-ins will appear here." />
      ) : (
        <Card>
          <DataTable
            ariaLabel="Clinic activity history"
            columns={[
              { key: 'visitor', label: 'Visitor' },
              { key: 'ref', label: 'Reference' },
              { key: 'checkedIn', label: 'Checked in' },
              { key: 'by', label: 'Checked in by', hideOnMobile: true },
              { key: 'completed', label: 'Completed' },
              { key: 'status', label: 'Status' },
            ]}
          >
            {data.items.map((v) => (
              <tr key={v.authorizationId} className="border-b border-line last:border-0 hover:bg-surface-1">
                <td className="px-3 py-3">
                  <p className="text-ink-900">{v.requesterName}</p>
                  <p className="text-xs text-ink-600">
                    {CATEGORY_LABELS[v.requesterCategory] ?? v.requesterCategory}
                  </p>
                </td>
                <td className="px-3 py-3 font-medium text-navy-900">{v.referenceNumber}</td>
                <td className="whitespace-nowrap px-3 py-3 text-ink-600">
                  {formatDateTime(v.checkedInAt)}
                </td>
                <td className="hidden whitespace-nowrap px-3 py-3 text-ink-600 md:table-cell">
                  {v.checkedInBy ?? '—'}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-ink-600">
                  {formatDateTime(v.completedAt)}
                </td>
                <td className="px-3 py-3">
                  <StatusBadge status={v.status} />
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
