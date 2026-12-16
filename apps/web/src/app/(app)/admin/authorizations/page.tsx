'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, DataTable, EmptyState, ErrorState, Loading, Pagination, PageHeader } from '@/components/ui';
import { StatusBadge } from '@/components/status-badge';
import { Dialog } from '@/components/dialog';
import { Field, Select, TextArea } from '@/components/form-fields';
import { RequireRole } from '@/components/require-role';
import { formatDateTime, CATEGORY_LABELS } from '@/lib/format';
import { useToast } from '@/components/toast';
import type { AuthorizationAdminItem, Paginated } from '@/types';

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'Active', CHECKED_IN: 'Checked in', COMPLETED: 'Completed', EXPIRED: 'Expired', REVOKED: 'Revoked',
};

function AdminAuthorizationsInner() {
  const params = useSearchParams();
  const [data, setData] = useState<Paginated<AuthorizationAdminItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [revoking, setRevoking] = useState<AuthorizationAdminItem | null>(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { toast } = useToast();

  const load = useCallback(() => {
    setLoading(true);
    const qs = new URLSearchParams({ page: String(page), limit: '10' });
    if (status) qs.set('status', status);
    api<Paginated<AuthorizationAdminItem>>(`/admin/authorizations?${qs}`)
      .then(setData)
      .then(() => setError(null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, status]);

  useEffect(() => {
    load();
  }, [load]);

  const revoke = async () => {
    if (!revoking) return;
    if (reason.trim().length < 10) {
      toast('error', 'A reason of at least 10 characters is required.');
      return;
    }
    setSubmitting(true);
    try {
      await api(`/admin/authorizations/${revoking.id}/revoke`, {
        method: 'POST',
        body: { reason: reason.trim() },
      });
      toast('success', 'Authorization revoked. The requester has been notified.');
      setRevoking(null);
      setReason('');
      load();
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Unable to revoke the authorization');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Authorizations"
        description="Issued QR authorizations and their lifecycle."
      />
      <div className="mb-4 w-full sm:max-w-44">
        <Field label="Status" htmlFor="aa-status">
          <Select id="aa-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </Select>
        </Field>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={load} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState title="No authorizations found" description="Approve a request to issue an authorization." />
      ) : (
        <Card>
          <DataTable
            ariaLabel="Authorizations"
            columns={[
              { key: 'ref', label: 'Reference' },
              { key: 'requester', label: 'Requester' },
              { key: 'issued', label: 'Issued' },
              { key: 'expires', label: 'Valid until' },
              { key: 'status', label: 'Status' },
              { key: 'action', label: '', className: 'text-right' },
            ]}
          >
            {data.items.map((a) => (
              <tr key={a.id} className="border-b border-line last:border-0 hover:bg-surface-1">
                <td className="px-3 py-3 font-medium text-navy-900">{a.request.referenceNumber}</td>
                <td className="px-3 py-3">
                  <p className="text-ink-900">{a.request.requesterName}</p>
                  <p className="text-xs text-ink-600">
                    {CATEGORY_LABELS[a.request.requesterCategory] ?? a.request.requesterCategory}
                  </p>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-ink-600">{formatDateTime(a.issuedAt)}</td>
                <td className="whitespace-nowrap px-3 py-3 text-ink-600">{formatDateTime(a.expiresAt)}</td>
                <td className="px-3 py-3"><StatusBadge status={a.status} /></td>
                <td className="px-3 py-3 text-right">
                  {(a.status === 'ACTIVE' || a.status === 'CHECKED_IN') && (
                    <Button
                      variant="danger"
                      onClick={() => {
                        setRevoking(a);
                        setReason('');
                      }}
                    >
                      Revoke
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </DataTable>
          <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
        </Card>
      )}

      <Dialog
        danger
        open={!!revoking}
        onClose={() => setRevoking(null)}
        title="Revoke this authorization"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRevoking(null)}>Cancel</Button>
            <Button variant="danger" onClick={revoke} loading={submitting}>
              Confirm revocation
            </Button>
          </>
        }
      >
        {revoking && (
          <>
            <p>
              The authorization for <strong>{revoking.request.requesterName}</strong> (
              {revoking.request.referenceNumber}) will stop working immediately. The requester
              will be notified and the action is recorded in the audit log.
            </p>
            <div className="mt-4">
              <Field label="Reason (required)" htmlFor="revoke-reason">
                <TextArea
                  id="revoke-reason"
                  maxLength={500}
                  placeholder="Why is this authorization being revoked?"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
            </div>
          </>
        )}
      </Dialog>
    </>
  );
}

export default function AdminAuthorizationsPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <Suspense>
        <AdminAuthorizationsInner />
      </Suspense>
    </RequireRole>
  );
}
