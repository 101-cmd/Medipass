'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from '@/hooks/use-session';
import { api } from '@/lib/api';
import { Card, EmptyState, ErrorState, Loading, PageHeader, StatCard } from '@/components/ui';
import { StatusBadge } from '@/components/status-badge';
import { formatDateTime } from '@/lib/format';
import type { RequestSummary } from '@/types';

interface RequesterDashboard {
  counts: { total: number; pending: number; approved: number; completed: number };
  recent: RequestSummary[];
}

interface ApproverDashboard {
  counts: { pending: number; decidedToday: number; rejectedToday: number };
  recentDecisions: {
    id: string;
    referenceNumber: string;
    status: string;
    decidedAt: string | null;
    requesterName: string;
    decidedByName: string | null;
  }[];
}

interface ClinicDashboard {
  counts: { checkedInToday: number; pendingCompletion: number };
  activeVisits: {
    authorizationId: string;
    referenceNumber: string;
    requesterName: string;
    requesterCategory: string;
    checkedInAt: string;
  }[];
}

export default function DashboardPage() {
  const { user } = useSession();
  const [data, setData] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    const endpoint =
      user.role === 'REQUESTER'
        ? '/requests/my/dashboard'
        : user.role === 'APPROVER'
          ? '/approvals/dashboard'
          : user.role === 'CLINIC'
            ? '/clinic/dashboard'
            : '/admin/reports';
    api<unknown>(endpoint)
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [user]);

  if (!user) return null;

  const greeting = (
    <PageHeader
      title={`Welcome, ${user.firstName}`}
      description={
        user.role === 'REQUESTER'
          ? 'Submit a clinic access request and track its progress here.'
          : user.role === 'APPROVER'
            ? 'Review pending requests and record your decisions.'
            : user.role === 'CLINIC'
              ? 'Verify authorizations and manage today’s visits.'
              : 'System overview of requests, authorizations and activity.'
      }
      actions={
        user.role === 'REQUESTER' ? (
          <Link
            href="/requests/new"
            className="rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700"
          >
            New request
          </Link>
        ) : user.role === 'CLINIC' ? (
          <Link
            href="/clinic/scan"
            className="rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700"
          >
            Verify a code
          </Link>
        ) : user.role === 'APPROVER' ? (
          <Link
            href="/approvals"
            className="rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700"
          >
            Open queue
          </Link>
        ) : null
      }
    />
  );

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;

  if (user.role === 'REQUESTER') {
    const d = data as RequesterDashboard;
    return (
      <>
        {greeting}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Total requests" value={d.counts.total} href="/requests" />
          <StatCard label="Pending" value={d.counts.pending} href="/requests?status=PENDING" />
          <StatCard label="Approved" value={d.counts.approved} href="/requests?status=APPROVED" />
          <StatCard label="Visits" value={d.counts.completed} href="/requests?status=COMPLETED" />
        </div>
        <h2 className="mb-3 mt-8 text-sm font-semibold text-navy-900">Recent requests</h2>
        {d.recent.length === 0 ? (
          <EmptyState
            title="No requests yet"
            description="When you submit a clinic access request it will appear here."
            action={
              <Link
                href="/requests/new"
                className="rounded-md bg-navy-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-navy-700"
              >
                Create your first request
              </Link>
            }
          />
        ) : (
          <Card>
            <ul className="divide-y divide-line">
              {d.recent.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/requests/${r.id}`}
                    className="flex flex-col gap-1 py-3 transition-colors hover:bg-surface-1 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-navy-900">{r.referenceNumber}</p>
                      <p className="truncate text-sm text-ink-600">{r.purpose}</p>
                    </div>
                    <div className="flex items-center gap-3 text-sm text-ink-600">
                      <span>{formatDateTime(r.submittedAt)}</span>
                      <StatusBadge status={r.status} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </>
    );
  }

  if (user.role === 'APPROVER') {
    const d = data as ApproverDashboard;
    return (
      <>
        {greeting}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Pending review" value={d.counts.pending} href="/approvals" />
          <StatCard label="Decided today" value={d.counts.decidedToday} />
          <StatCard label="Rejected today" value={d.counts.rejectedToday} />
        </div>
        <h2 className="mb-3 mt-8 text-sm font-semibold text-navy-900">Recent decisions</h2>
        {d.recentDecisions.length === 0 ? (
          <EmptyState
            title="No decisions yet"
            description="Requests you approve or reject will be listed here."
          />
        ) : (
          <Card>
            <ul className="divide-y divide-line">
              {d.recentDecisions.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-navy-900">{r.referenceNumber}</p>
                    <p className="truncate text-sm text-ink-600">
                      {r.requesterName} · {formatDateTime(r.decidedAt)}
                    </p>
                  </div>
                  <StatusBadge status={r.status} />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </>
    );
  }

  if (user.role === 'CLINIC') {
    const d = data as ClinicDashboard;
    return (
      <>
        {greeting}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Checked in today" value={d.counts.checkedInToday} />
          <StatCard label="Awaiting completion" value={d.counts.pendingCompletion} href="/clinic/visits" />
        </div>
        <h2 className="mb-3 mt-8 text-sm font-semibold text-navy-900">Active visits</h2>
        {d.activeVisits.length === 0 ? (
          <EmptyState
            title="No active visits"
            description="Verify an authorization code to check someone in."
            action={
              <Link
                href="/clinic/scan"
                className="rounded-md bg-navy-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-navy-700"
              >
                Open verifier
              </Link>
            }
          />
        ) : (
          <Card>
            <ul className="divide-y divide-line">
              {d.activeVisits.map((v) => (
                <li key={v.authorizationId} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-navy-900">{v.requesterName}</p>
                    <p className="text-sm text-ink-600">
                      {v.referenceNumber} · checked in {formatDateTime(v.checkedInAt)}
                    </p>
                  </div>
                  <Link
                    href="/clinic/visits"
                    className="rounded-md border border-line px-3 py-1.5 text-sm font-medium text-navy-900 hover:bg-surface-1"
                  >
                    Manage
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </>
    );
  }

  // ADMIN
  const d = data as { totals: Record<string, number> };
  const t = d.totals ?? {};
  return (
    <>
      {greeting}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Users" value={t.users ?? 0} href="/admin/users" hint={`${t.activeUsers ?? 0} active`} />
        <StatCard label="Pending" value={t.pending ?? 0} href="/admin/requests?status=PENDING" />
        <StatCard label="Requests" value={t.requests ?? 0} href="/admin/requests" />
        <StatCard label="Checked in" value={t.checkedInVisits ?? 0} />
        <StatCard label="Expired" value={t.expiredAuthorizations ?? 0} href="/admin/authorizations?status=EXPIRED" />
        <StatCard label="Revoked" value={t.revokedAuthorizations ?? 0} href="/admin/authorizations?status=REVOKED" />
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link
          href="/admin/reports"
          className="rounded-md border border-line bg-surface-0 px-4 py-2 text-sm font-medium text-navy-900 hover:bg-surface-1"
        >
          View reports
        </Link>
        <Link
          href="/admin/audit-logs"
          className="rounded-md border border-line bg-surface-0 px-4 py-2 text-sm font-medium text-navy-900 hover:bg-surface-1"
        >
          Browse audit log
        </Link>
        <Link
          href="/admin/settings"
          className="rounded-md border border-line bg-surface-0 px-4 py-2 text-sm font-medium text-navy-900 hover:bg-surface-1"
        >
          System settings
        </Link>
      </div>
    </>
  );
}
