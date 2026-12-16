'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, EmptyState, ErrorState, Loading, PageHeader, Pagination } from '@/components/ui';
import { timeAgo, formatDateTime } from '@/lib/format';
import type { NotificationItem, Paginated } from '@/types';

interface NotificationList extends Paginated<NotificationItem> {
  unread: number;
}

export default function NotificationsPage() {
  const [data, setData] = useState<NotificationList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  const load = useCallback(() => {
    setLoading(true);
    api<NotificationList>(`/notifications?page=${page}&limit=20`)
      .then(setData)
      .then(() => setError(null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id: string) => {
    try {
      await api(`/notifications/${id}/read`, { method: 'PATCH' });
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to update notification');
    }
  };

  const markAllRead = async () => {
    try {
      await api('/notifications/read-all', { method: 'POST' });
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to update notifications');
    }
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Updates about your requests and authorizations."
        actions={
          data && data.unread > 0 ? (
            <Button variant="secondary" onClick={markAllRead}>
              Mark all as read ({data.unread})
            </Button>
          ) : null
        }
      />
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} retry={load} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState title="No notifications" description="You are all caught up." />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {data.items.map((n) => {
              const unread = !n.readAt;
              return (
                <li
                  key={n.id}
                  className={`flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:justify-between ${
                    unread ? 'bg-navy-50/50' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-sm font-medium text-navy-900">
                      {unread && (
                        <span
                          aria-label="Unread"
                          title="Unread"
                          className="inline-block h-2 w-2 shrink-0 rounded-full bg-teal-accent"
                        />
                      )}
                      {n.title}
                    </p>
                    <p className="mt-0.5 text-sm text-ink-900">{n.message}</p>
                    <p className="mt-1 text-xs text-ink-600" title={formatDateTime(n.createdAt)}>
                      {timeAgo(n.createdAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {n.link && (
                      <Link
                        href={n.link}
                        className="text-sm font-medium text-teal-accent hover:underline"
                      >
                        Open
                      </Link>
                    )}
                    {unread && (
                      <button
                        type="button"
                        onClick={() => markRead(n.id)}
                        className="rounded-md border border-line px-2.5 py-1 text-xs font-medium text-navy-900 hover:bg-surface-1"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
        </Card>
      )}
    </>
  );
}
