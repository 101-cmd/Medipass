export type Role = 'REQUESTER' | 'APPROVER' | 'CLINIC' | 'ADMIN';
export type MemberCategory = 'STUDENT' | 'CONTRACT_STAFF' | 'EMPLOYEE' | 'OTHER';
export type AccountStatus = 'PENDING_APPROVAL' | 'ACTIVE' | 'DEACTIVATED';
export type RequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CHECKED_IN'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'REVOKED';
export type AuthorizationStatus = 'ACTIVE' | 'CHECKED_IN' | 'COMPLETED' | 'EXPIRED' | 'REVOKED';

export interface SessionUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  category?: MemberCategory;
  memberReference?: string | null;
  mustChangePassword?: boolean;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface RequestSummary {
  id: string;
  referenceNumber: string;
  purpose: string;
  status: RequestStatus;
  category: MemberCategory;
  submittedAt: string;
  decidedAt: string | null;
  decidedBy: { id: string; name: string } | null;
  decisionNote: string | null;
  createdAt: string;
  updatedAt: string;
  requester: {
    id: string;
    name: string;
    email: string;
    category: MemberCategory;
    memberReference: string | null;
  };
  authorization:
    | {
        id: string;
        status: AuthorizationStatus;
        issuedAt: string;
        expiresAt: string;
        checkedInAt: string | null;
        completedAt: string | null;
        revokedAt: string | null;
        revocationReason: string | null;
      }
    | null;
}

export interface SlipData {
  referenceNumber: string;
  organizationName: string;
  requesterName: string;
  requesterCategory: MemberCategory;
  issuedAt: string;
  expiresAt: string;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'CHECKED_IN' | 'COMPLETED';
  qrPayload: string | null;
  shortCode: string | null;
}

export interface VerificationResult {
  outcome: 'VALID' | 'ALREADY_USED' | 'EXPIRED' | 'REVOKED' | 'NOT_APPROVED' | 'INVALID';
  message: string;
  authorization?: {
    id: string;
    referenceNumber: string;
    requesterName: string;
    requesterCategory: MemberCategory;
    issuedAt: string;
    expiresAt: string;
  };
}

export interface CheckInResult {
  authorizationId: string;
  referenceNumber: string;
  requesterName: string;
  requesterCategory: MemberCategory;
  checkedInAt: string;
  status: string;
}

export interface VisitItem {
  authorizationId: string;
  referenceNumber: string;
  requesterName: string;
  requesterCategory: MemberCategory;
  status: AuthorizationStatus;
  checkedInAt: string | null;
  completedAt: string | null;
  checkedInBy: string | null;
  expiresAt: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface UserRecord {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  category: MemberCategory;
  memberReference: string | null;
  isActive: boolean;
  accountStatus?: AccountStatus;
  mustChangePassword: boolean;
  hasPassword?: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AllowedEmailItem {
  id: string;
  email: string;
  role: Role;
  category: MemberCategory;
  memberReference: string | null;
  claimedAt: string | null;
  createdAt: string;
  addedBy: string | null;
  claimedByUser: { id: string; name: string } | null;
}

export interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
  actor: { firstName: string; lastName: string; email: string; role: string } | null;
}

export interface AuthorizationAdminItem {
  id: string;
  status: AuthorizationStatus;
  issuedAt: string;
  expiresAt: string;
  checkedInAt: string | null;
  completedAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  checkedInBy: string | null;
  request: {
    id: string;
    referenceNumber: string;
    requesterName: string;
    requesterEmail: string;
    requesterCategory: MemberCategory;
  };
}

export interface PublicSettings {
  organizationName: string;
  defaultValidityHours: number;
}

export interface ReportsData {
  totals: {
    requests: number;
    pending: number;
    approved: number;
    rejected: number;
    checkedInVisits: number;
    completedVisits: number;
    expiredAuthorizations: number;
    revokedAuthorizations: number;
    users: number;
    activeUsers: number;
  };
  trend: { date: string; count: number }[];
  byCategory: { category: MemberCategory; count: number }[];
  windowDays: number;
  generatedAt: string;
}
