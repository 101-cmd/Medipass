'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, DataTable, EmptyState, ErrorState, Loading, Pagination, PageHeader } from '@/components/ui';
import { Field, Select } from '@/components/form-fields';
import { RequireRole } from '@/components/require-role';
import { formatDateTime } from '@/lib/format';
import type { AuditLogItem, Paginated } from '@/types';

function AuditLogsInner() {
  const [data, setData] = useState<Paginated<AuditLogItem> | null>(null);
  const [actions, setActions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [days, setDays] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    const qs = new URLSearchParams({ page: String(page), limit: '20' });
    if (action) qs.set('action', action);
    if (days) qs.set('days', days);
    api<Paginated<AuditLogItem>>(`/admin/audit-logs?${qs}`)
      .then(setData)
      .then(() => setError(null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, action, days]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api<{ actions: string[] }>('/admin/audit-logs/actions')
      .then((a) => setActions(a.actions))
      .catch(() => undefined);
  }, []);

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Append-only record of important actions. Audit entries cannot be edited or deleted."
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <div className="w-full sm:max-w-64">
          <Field label="Action" htmlFor="al-action">
            <Select id="al-action" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
              <option value="">All actions</option>
              {actions.map((a) => (
                <option key={a} value={a}>{a.replaceAll('_', ' ').toLowerCase()}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="w-full sm:max-w-44">
          <Field label="Period" htmlFor="al-days">
            <Select id="al-days" value={days} onChange={(e) => { setDays(e.target.value); setPage(1); }}>
              <option value="">All time</option>
              <option value="1">Last 24 hours</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </Select>
          </Field>
        </div>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={load} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState title="No audit entries" description="Try different filters." />
      ) : (
        <Card>
          <DataTable
            ariaLabel="Audit log entries"
            columns={[
              { key: 'time', label: 'Time' },
              { key: 'actor', label: 'Actor' },
              { key: 'action', label: 'Action' },
              { key: 'entity', label: 'Entity', hideOnMobile: true },
              { key: 'meta', label: 'Details', className: 'max-w-64' },
            ]}
          >
            {data.items.map((a) => (
              <tr key={a.id} className="border-b border-line last:border-0 align-top hover:bg-surface-1">
                <td className="whitespace-nowrap px-3 py-3 text-ink-600">{formatDateTime(a.createdAt)}</td>
                <td className="px-3 py-3">
                  {a.actor ? (
                    <>
                      <p className="text-ink-900">{a.actor.firstName} {a.actor.lastName}</p>
                      <p className="text-xs text-ink-600">{a.actor.role.toLowerCase()}</p>
                    </>
                  ) : (
                    <p className="text-ink-600">System</p>
                  )}
                </td>
                <td className="px-3 py-3">
                  <span className="rounded-full bg-navy-50 px-2.5 py-0.5 text-xs font-medium text-navy-800">
                    {a.action.replaceAll('_', ' ').toLowerCase()}
                  </span>
                </td>
                <td className="hidden px-3 py-3 text-ink-600 md:table-cell">
                  {a.entityType}
                  {a.entityId ? ` · ${a.entityId.slice(-6)}` : ''}
                </td>
                <td className="max-w-64 px-3 py-3">
                  <code className="break-all text-xs text-ink-600">
                    {Object.keys(a.metadata ?? {}).length > 0
                      ? JSON.stringify(a.metadata)
                      : '—'}
                  </code>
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

export default function AdminAuditLogsPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <AuditLogsInner />
    </RequireRole>
  );
}
