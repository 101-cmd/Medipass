'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, DataTable, EmptyState, ErrorState, Loading, Pagination, PageHeader } from '@/components/ui';
import { StatusBadge } from '@/components/status-badge';
import { Dialog } from '@/components/dialog';
import { formatDateTime, timeAgo, CATEGORY_LABELS } from '@/lib/format';
import { useToast } from '@/components/toast';
import type { Paginated, VisitItem } from '@/types';

export default function ActiveVisitsPage() {
  const [data, setData] = useState<Paginated<VisitItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [completing, setCompleting] = useState<VisitItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { toast } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    api<Paginated<VisitItem>>(`/clinic/visits?filter=ACTIVE&page=${page}&limit=10`)
      .then(setData)
      .then(() => setError(null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  const complete = async () => {
    if (!completing) return;
    setSubmitting(true);
    try {
      await api(`/clinic/visits/${completing.authorizationId}/complete`, { method: 'POST' });
      toast('success', 'Visit marked as completed.');
      setCompleting(null);
      load();
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Unable to complete the visit');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Active visits"
        description="Checked-in visits awaiting completion."
      />
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={load} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No active visits"
          description="No one is currently checked in at the clinic."
        />
      ) : (
        <Card>
          <DataTable
            ariaLabel="Active clinic visits"
            columns={[
              { key: 'visitor', label: 'Visitor' },
              { key: 'ref', label: 'Reference' },
              { key: 'checkedIn', label: 'Checked in' },
              { key: 'expires', label: 'Authorization valid until', hideOnMobile: true },
              { key: 'action', label: '', className: 'text-right' },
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
                  <span className="ml-1 text-xs">({timeAgo(v.checkedInAt ?? '')})</span>
                </td>
                <td className="hidden whitespace-nowrap px-3 py-3 text-ink-600 md:table-cell">
                  {formatDateTime(v.expiresAt)}
                </td>
                <td className="px-3 py-3 text-right">
                  <Button variant="secondary" onClick={() => setCompleting(v)}>
                    Mark completed
                  </Button>
                </td>
              </tr>
            ))}
          </DataTable>
          <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
        </Card>
      )}

      <Dialog
        open={!!completing}
        onClose={() => setCompleting(null)}
        title="Mark the visit as completed?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCompleting(null)}>
              Cancel
            </Button>
            <Button onClick={complete} loading={submitting}>
              Confirm completion
            </Button>
          </>
        }
      >
        {completing && (
          <p>
            This records that <strong>{completing.requesterName}</strong> ({completing.referenceNumber})
            has finished the clinic visit.
          </p>
        )}
      </Dialog>
    </>
  );
}
