import type { Role, RequestStatus } from '@/types';

export const ROLE_LABELS: Record<Role, string> = {
  REQUESTER: 'Member',
  APPROVER: 'Approving officer',
  CLINIC: 'Clinic personnel',
  ADMIN: 'Administrator',
};

export const CATEGORY_LABELS: Record<string, string> = {
  STUDENT: 'Student',
  CONTRACT_STAFF: 'Contract staff',
  EMPLOYEE: 'Employee',
  OTHER: 'Member',
};

export const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CHECKED_IN: 'Checked in',
  COMPLETED: 'Completed',
  EXPIRED: 'Expired',
  REVOKED: 'Revoked',
  ACTIVE: 'Active',
};

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

export function timeAgo(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d ago`;
  return formatDate(iso);
}

export function initials(firstName: string, lastName: string): string {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
}

export function statusTone(status: RequestStatus | string): string {
  switch (status) {
    case 'PENDING':
      return 'bg-status-pending-bg text-status-pending-fg';
    case 'APPROVED':
      return 'bg-status-approved-bg text-status-approved-fg';
    case 'REJECTED':
      return 'bg-status-rejected-bg text-status-rejected-fg';
    case 'CHECKED_IN':
    case 'ACTIVE':
      return 'bg-status-checkedin-bg text-status-checkedin-fg';
    case 'COMPLETED':
      return 'bg-status-completed-bg text-status-completed-fg';
    case 'EXPIRED':
      return 'bg-status-expired-bg text-status-expired-fg';
    case 'REVOKED':
      return 'bg-status-revoked-bg text-status-revoked-fg';
    default:
      return 'bg-surface-2 text-ink-600';
  }
}
