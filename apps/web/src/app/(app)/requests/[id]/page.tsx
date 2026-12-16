'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, ErrorState, Loading, PageHeader } from '@/components/ui';
import { StatusBadge } from '@/components/status-badge';
import { formatDateTime, CATEGORY_LABELS } from '@/lib/format';
import type { RequestSummary } from '@/types';

interface TimelineEvent {
  label: string;
  at: string | null;
  done: boolean;
}

function buildTimeline(r: RequestSummary): TimelineEvent[] {
  const events: TimelineEvent[] = [
    { label: 'Submitted', at: r.submittedAt, done: true },
    {
      label: 'Decision',
      at: r.decidedAt,
      done: r.status !== 'PENDING',
    },
  ];
  if (r.authorization) {
    events.push(
      {
        label: 'Checked in at clinic',
        at: r.authorization.checkedInAt,
        done: !!r.authorization.checkedInAt,
      },
      {
        label: 'Visit completed',
        at: r.authorization.completedAt,
        done: !!r.authorization.completedAt,
      },
    );
    if (r.authorization.revokedAt) {
      events.push({
        label: 'Authorization revoked',
        at: r.authorization.revokedAt,
        done: true,
      });
    }
  }
  return events;
}

export default function RequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [request, setRequest] = useState<RequestSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<RequestSummary>(`/requests/${id}`)
      .then(setRequest)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const load = () => {
    setLoading(true);
    api<RequestSummary>(`/requests/${id}`)
      .then(setRequest)
      .then(() => setError(null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} retry={load} />;
  if (!request) return null;

  const hasActiveAuthorization =
    request.authorization && ['ACTIVE'].includes(request.authorization.status) && request.status === 'APPROVED';

  return (
    <>
      <PageHeader
        title={request.referenceNumber}
        description={`Submitted ${formatDateTime(request.submittedAt)}`}
        actions={
          hasActiveAuthorization ? (
            <Button onClick={() => (window.location.href = `/requests/${request.id}/slip`)}>
              Open authorization slip
            </Button>
          ) : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Request">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">Status</dt>
                <dd className="mt-1">
                  <StatusBadge status={request.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">Category</dt>
                <dd className="mt-1 text-sm text-ink-900">
                  {CATEGORY_LABELS[request.category] ?? request.category}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                  Reason for the visit
                </dt>
                <dd className="mt-1 text-sm text-ink-900">{request.purpose}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                  Decided by
                </dt>
                <dd className="mt-1 text-sm text-ink-900">
                  {request.decidedBy ? `${request.decidedBy.name} · ${formatDateTime(request.decidedAt)}` : '—'}
                </dd>
              </div>
            </dl>
          </Card>

          {request.decisionNote && (
            <Card
              title={
                request.status === 'REJECTED'
                  ? 'Rejection reason'
                  : request.status === 'REVOKED'
                    ? 'Revocation note'
                    : 'Decision note'
              }
            >
              <p className="text-sm text-ink-900">{request.decisionNote}</p>
            </Card>
          )}

          {request.authorization && (
            <Card title="Authorization">
              <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">State</dt>
                  <dd className="mt-1">
                    <StatusBadge status={request.authorization.status} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                    Valid until
                  </dt>
                  <dd className="mt-1 text-sm text-ink-900">
                    {formatDateTime(request.authorization.expiresAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                    Checked in
                  </dt>
                  <dd className="mt-1 text-sm text-ink-900">
                    {formatDateTime(request.authorization.checkedInAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                    Completed
                  </dt>
                  <dd className="mt-1 text-sm text-ink-900">
                    {formatDateTime(request.authorization.completedAt)}
                  </dd>
                </div>
                {request.authorization.revocationReason && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                      Revocation reason
                    </dt>
                    <dd className="mt-1 text-sm text-ink-900">
                      {request.authorization.revocationReason}
                    </dd>
                  </div>
                )}
              </dl>
            </Card>
          )}
        </div>

        <Card title="Timeline">
          <ol className="flex flex-col">
            {buildTimeline(request).map((e, i) => (
              <li key={i} className="relative flex gap-3 pb-6 last:pb-0">
                {i < buildTimeline(request).length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`absolute left-[7px] top-4 h-full w-0.5 ${e.done ? 'bg-teal-accent' : 'bg-line'}`}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={`relative mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${
                    e.done ? 'border-teal-accent bg-teal-accent' : 'border-line bg-white'
                  }`}
                />
                <div className="min-w-0">
                  <p className={`text-sm font-medium ${e.done ? 'text-navy-900' : 'text-ink-600'}`}>
                    {e.label}
                  </p>
                  <p className="text-xs text-ink-600">{e.at ? formatDateTime(e.at) : 'Not yet'}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <p className="mt-6">
        <Link href="/requests" className="text-sm font-medium text-teal-accent hover:underline">
          ← Back to my requests
        </Link>
      </p>
    </>
  );
}
