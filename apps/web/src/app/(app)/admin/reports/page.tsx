'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, ErrorState, Loading, PageHeader, StatCard } from '@/components/ui';
import { RequireRole } from '@/components/require-role';
import { CATEGORY_LABELS, formatDateTime } from '@/lib/format';
import type { ReportsData } from '@/types';

function ReportsInner() {
  const [data, setData] = useState<ReportsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api<ReportsData>('/admin/reports?days=30')
      .then(setData)
      .then(() => setError(null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} retry={load} />;
  if (!data) return null;

  const maxTrend = Math.max(...data.trend.map((t) => t.count), 1);

  return (
    <>
      <PageHeader
        title="Reports"
        description={`Operational summary for the last ${data.windowDays} days. All figures are live database queries.`}
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Total requests" value={data.totals.requests} />
        <StatCard label="Pending" value={data.totals.pending} />
        <StatCard label="Approved" value={data.totals.approved} />
        <StatCard label="Rejected" value={data.totals.rejected} />
        <StatCard label="Expired" value={data.totals.expiredAuthorizations} />
        <StatCard label="Checked-in visits" value={data.totals.checkedInVisits} />
        <StatCard label="Completed visits" value={data.totals.completedVisits} />
        <StatCard label="Revoked" value={data.totals.revokedAuthorizations} />
        <StatCard label="Users" value={data.totals.users} hint={`${data.totals.activeUsers} active`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Request trend (submissions per bucket)">
          {data.trend.every((t) => t.count === 0) ? (
            <p className="py-8 text-center text-sm text-ink-600">No requests in this period.</p>
          ) : (
            <ul className="flex h-44 items-end gap-2">
              {data.trend.map((t) => (
                <li key={t.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span className="text-xs tabular-nums text-ink-600">{t.count}</span>
                  <div
                    className="w-full max-w-10 rounded-t-sm bg-navy-700"
                    style={{ height: `${Math.max((t.count / maxTrend) * 100, 2)}%` }}
                    role="img"
                    aria-label={`${t.date}: ${t.count} requests`}
                  />
                  <span className="text-[10px] text-ink-600">{t.date.slice(5)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Requests by requester category">
          {data.byCategory.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-600">No data yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {data.byCategory.map((c) => {
                const total = data.byCategory.reduce((s, x) => s + x.count, 0);
                const pct = Math.round((c.count / total) * 100);
                return (
                  <li key={c.category}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="text-ink-900">{CATEGORY_LABELS[c.category] ?? c.category}</span>
                      <span className="tabular-nums text-ink-600">
                        {c.count} · {pct}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-surface-2">
                      <div
                        className="h-2 rounded-full bg-teal-accent"
                        style={{ width: `${pct}%` }}
                        role="img"
                        aria-label={`${CATEGORY_LABELS[c.category] ?? c.category}: ${c.count}`}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
      <p className="mt-4 text-xs text-ink-600">Generated {formatDateTime(data.generatedAt)}</p>
    </>
  );
}

export default function AdminReportsPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <ReportsInner />
    </RequireRole>
  );
}
