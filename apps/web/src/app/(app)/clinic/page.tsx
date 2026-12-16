'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Card, DataTable, EmptyState, ErrorState, Loading, PageHeader, StatCard } from '@/components/ui';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/button';
import { formatDateTime, timeAgo } from '@/lib/format';
import type { Paginated, VisitItem } from '@/types';

interface ClinicDashboardData {
  counts: { checkedInToday: number; pendingCompletion: number };
  activeVisits: {
    authorizationId: string;
    referenceNumber: string;
    requesterName: string;
    requesterCategory: string;
    checkedInAt: string;
    expiresAt: string;
  }[];
}

export default function ClinicPage() {
  const [data, setData] = useState<ClinicDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api<ClinicDashboardData>('/clinic/dashboard')
      .then(setData)
      .then(() => setError(null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHeader
        title="Clinic dashboard"
        description="Today's check-ins and visits awaiting completion."
        actions={
          <Link
            href="/clinic/scan"
            className="rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700"
          >
            Verify a code
          </Link>
        }
      />
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={load} />
      ) : !data ? null : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label="Checked in today" value={data.counts.checkedInToday} />
            <StatCard
              label="Awaiting completion"
              value={data.counts.pendingCompletion}
              href="/clinic/visits"
            />
          </div>
          <h2 className="mb-3 mt-8 text-sm font-semibold text-navy-900">Active visits</h2>
          {data.activeVisits.length === 0 ? (
            <EmptyState
              title="No active visits"
              description="No one is currently checked in. Verify an authorization code to start a visit."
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
                {data.activeVisits.map((v) => (
                  <li key={v.authorizationId} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-medium text-navy-900">{v.requesterName}</p>
                      <p className="text-sm text-ink-600">
                        {v.referenceNumber} · checked in {timeAgo(v.checkedInAt)}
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
      )}
    </>
  );
}
