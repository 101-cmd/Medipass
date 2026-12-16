'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from '@/hooks/use-session';
import { api } from '@/lib/api';
import { ROLE_LABELS, initials } from '@/lib/format';
import { Wordmark } from '@/components/logo';
import type { Role } from '@/types';

interface NavItem {
  href: string;
  label: string;
  roles: Role[];
}

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Overview',
    items: [
      { href: '/dashboard', label: 'Dashboard', roles: ['REQUESTER', 'APPROVER', 'CLINIC', 'ADMIN'] },
      { href: '/notifications', label: 'Notifications', roles: ['REQUESTER', 'APPROVER', 'CLINIC', 'ADMIN'] },
    ],
  },
  {
    section: 'Requests',
    items: [
      { href: '/requests', label: 'My requests', roles: ['REQUESTER'] },
      { href: '/requests/new', label: 'New request', roles: ['REQUESTER'] },
    ],
  },
  {
    section: 'Approvals',
    items: [
      { href: '/approvals', label: 'Approval queue', roles: ['APPROVER', 'ADMIN'] },
      { href: '/approvals/history', label: 'Decision history', roles: ['APPROVER', 'ADMIN'] },
    ],
  },
  {
    section: 'Clinic',
    items: [
      { href: '/clinic/scan', label: 'Verify code', roles: ['CLINIC', 'ADMIN'] },
      { href: '/clinic', label: 'Clinic dashboard', roles: ['CLINIC', 'ADMIN'] },
      { href: '/clinic/visits', label: 'Active visits', roles: ['CLINIC', 'ADMIN'] },
      { href: '/clinic/history', label: 'Activity history', roles: ['CLINIC', 'ADMIN'] },
    ],
  },
  {
    section: 'Administration',
    items: [
      { href: '/admin/users', label: 'Users', roles: ['ADMIN'] },
      { href: '/admin/requests', label: 'Requests', roles: ['ADMIN'] },
      { href: '/admin/authorizations', label: 'Authorizations', roles: ['ADMIN'] },
      { href: '/admin/reports', label: 'Reports', roles: ['ADMIN'] },
      { href: '/admin/audit-logs', label: 'Audit log', roles: ['ADMIN'] },
      { href: '/admin/settings', label: 'Settings', roles: ['ADMIN'] },
    ],
  },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user } = useSession();
  if (!user) return null;

  return (
    <nav aria-label="Main navigation" className="flex flex-col gap-5">
      {NAV.map((group) => {
        const items = group.items.filter((i) => i.roles.includes(user.role));
        if (items.length === 0) return null;
        return (
          <div key={group.section}>
            <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-white/50">
              {group.section}
            </p>
            <ul className="flex flex-col gap-0.5">
              {items.map((item) => {
                const active =
                  item.href === '/dashboard' || item.href === '/clinic'
                    ? pathname === item.href
                    : pathname === item.href ||
                      (item.href !== '/requests/new' &&
                        item.href !== '/clinic/scan' &&
                        pathname.startsWith(item.href + '/'));
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={`block rounded-md px-3 py-1.5 text-sm transition-colors ${
                        active
                          ? 'bg-white/15 font-medium text-white'
                          : 'text-white/75 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, signOut } = useSession();
  return (
    <div className="flex h-full flex-col justify-between gap-6 overflow-y-auto bg-navy-900 p-4">
      <div>
        <div className="px-3 pb-6 pt-2">
          <Link href="/dashboard" onClick={onNavigate} aria-label="MediPass home">
            <Wordmark inverted />
          </Link>
        </div>
        <NavLinks onNavigate={onNavigate} />
      </div>
      {user && (
        <div className="border-t border-white/10 px-3 pb-2 pt-4">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-sm font-semibold text-white"
            >
              {initials(user.firstName, user.lastName)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">
                {user.firstName} {user.lastName}
              </p>
              <p className="truncate text-xs text-white/60">{ROLE_LABELS[user.role]}</p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <Link
              href="/profile"
              onClick={onNavigate}
              className="flex-1 rounded-md border border-white/20 px-3 py-1.5 text-center text-xs font-medium text-white/85 hover:bg-white/10"
            >
              Profile
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className="flex-1 rounded-md border border-white/20 px-3 py-1.5 text-center text-xs font-medium text-white/85 hover:bg-white/10"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSession();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (user) {
      api<{ unread: number }>('/notifications?limit=1')
        .then((d) => setUnread(d.unread ?? 0))
        .catch(() => setUnread(0));
    }
  }, [user, pathname]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (!loading && user?.mustChangePassword && pathname !== '/profile') {
      router.replace('/profile');
    }
  }, [loading, user, router, pathname]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div
          role="status"
          className="h-6 w-6 animate-spin rounded-full border-2 border-navy-700 border-t-transparent"
        >
          <span className="sr-only">Loading</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-sm text-ink-600">
        Redirecting to sign in…
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block" aria-label="Sidebar">
        <div className="fixed inset-y-0 w-64">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-navy-950/50"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-xl">
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-surface-0/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              className="rounded-md border border-line p-2 text-navy-900 hover:bg-surface-1 lg:hidden"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
            <p className="hidden text-sm text-ink-600 sm:block">
              Clinic access authorization
            </p>
          </div>
          <Link
            href="/notifications"
            className="relative rounded-md border border-line bg-white px-3 py-1.5 text-sm font-medium text-navy-900 hover:bg-surface-1"
          >
            <span className="inline-flex items-center gap-2">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M8 1.8a4 4 0 0 0-4 4v2.4L2.8 11h10.4L12 8.2V5.8a4 4 0 0 0-4-4Zm-1.6 10.4a1.6 1.6 0 0 0 3.2 0"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </svg>
              Notifications
            </span>
            {unread > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-700 px-1 text-[11px] font-semibold text-white">
                {unread > 99 ? '99+' : unread}
                <span className="sr-only"> unread</span>
              </span>
            )}
          </Link>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
          {children}
        </main>
        <footer className="border-t border-line bg-surface-0 px-4 py-3 text-center text-xs text-ink-600 sm:px-6">
          MediPass · Clinic access authorization
        </footer>
      </div>
    </div>
  );
}
