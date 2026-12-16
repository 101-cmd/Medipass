'use client';

import { ROLE_LABELS } from '@/lib/format';
import type { Role } from '@/types';

const ROLE_TONE: Record<Role, string> = {
  REQUESTER: 'bg-navy-50 text-navy-800',
  APPROVER: 'bg-status-checkedin-bg text-status-checkedin-fg',
  CLINIC: 'bg-status-completed-bg text-status-completed-fg',
  ADMIN: 'bg-status-rejected-bg text-status-rejected-fg',
};

/** Role badge with the human-readable label (never color alone). */
export function RoleLabelsBadge({ role }: { role: Role | string }) {
  const label =
    role in ROLE_LABELS ? ROLE_LABELS[role as Role] : role;
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${ROLE_TONE[role as Role] ?? 'bg-surface-2 text-ink-600'}`}
    >
      {label}
    </span>
  );
}
