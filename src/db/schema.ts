import type { ObjectId } from 'mongodb';
import type { ResourceStatus, UserRole } from '@/types';

export const COLLECTIONS = {
  users: 'users',
  accounts: 'accounts',
  sessions: 'sessions',
  verificationTokens: 'verification_tokens',
  reputationLogs: 'reputation_logs',
  resourceFiles: 'resource_files',
  resourceFileVersions: 'resource_file_versions',
  resourceReviewAssignments: 'resource_review_assignments',
  resourceReviewEvents: 'resource_review_events',
  resourceReports: 'resource_reports',
  resourceCatalog: 'resource_catalog',
} as const;

export interface UserDoc {
  _id?: ObjectId | string;
  id?: string;
  name: string;
  email: string;
  emailVerified?: Date | null;
  image?: string | null;
  regNo?: string | null;
  department?: string | null;
  role: UserRole;
  reputation: number;
  isVerified: boolean;
  disabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AccountDoc {
  _id?: ObjectId | string;
  userId: ObjectId | string;
  type: string;
  provider: string;
  providerAccountId: string;
  refresh_token?: string | null;
  access_token?: string | null;
  expires_at?: number | null;
  token_type?: string | null;
  scope?: string | null;
  id_token?: string | null;
  session_state?: string | null;
}

export interface SessionDoc {
  _id?: ObjectId | string;
  sessionToken: string;
  userId: ObjectId | string;
  expires: Date;
}

export interface VerificationTokenDoc {
  _id?: ObjectId | string;
  identifier: string;
  token: string;
  expires: Date;
}

export interface ReputationLogDoc {
  _id?: ObjectId | string;
  id: string;
  userId: string;
  action: string;
  points: number;
  resourceId?: string | null;
  notes?: string | null;
  createdAt: Date;
}

export interface ResourceFileDoc {
  _id?: string;
  id: string;
  uploaderId: string;
  objectKey: string;
  contentType: string;
  contentLength: number;
  status: ResourceStatus;
  visibility: 'UNP' | 'PUB';
  deletedAt: Date | null;
  currentVersion: number;
  migrationAttention: boolean;
  legacyStatus?: string | null;
  legacyVisibility?: string | null;
  createdAt: Date;
}

export interface ResourceFileVersionDoc {
  _id?: string;
  id: string;
  resourceId: string;
  version: number;
  objectKey: string;
  contentType: string;
  contentLength: number;
  createdBy: string;
  createdAt: Date;
}

export interface ResourceReviewAssignmentDoc {
  _id?: string;
  id: string;
  resourceId: string;
  reviewerId: string;
  assignedById: string | null;
  source: 'SELF_CLAIM' | 'DIRECT' | 'INVITATION' | 'OWNER_REQUEST';
  invitationStatus:
    | 'NONE'
    | 'REQUESTED'
    | 'PENDING'
    | 'ACCEPTED'
    | 'DECLINED'
    | 'EXPIRED'
    | 'REVOKED';
  assignmentStatus: 'ACTIVE' | 'CLOSED' | 'REVOKED' | 'DECLINED';
  resourceVersion: number;
  invitedAt: Date | null;
  acceptedAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
}

export interface ResourceReviewEventDoc {
  _id?: string;
  id: string;
  resourceId: string;
  assignmentId: string | null;
  actorId: string | null;
  targetUserId: string | null;
  eventType: string;
  fromStatus: string | null;
  toStatus: string | null;
  resourceVersion: number;
  comment: string | null;
  createdAt: Date;
}

export interface ResourceReportDoc {
  _id?: string;
  id: string;
  resourceId: string;
  reporterUserId: string | null;
  reporterGuestId: string | null;
  reason: 'INCORRECT_CONTENT' | 'DUPLICATE' | 'INAPPROPRIATE' | 'WRONG_TAGGING';
  notes: string;
  status: 'OPEN' | 'RESOLVED';
  resolvedById: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
}

export interface ResourceCatalogDoc {
  _id?: string;
  resourceId: string;
  title: string;
  description: string | null;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  moduleNumber: number;
  resourceType: string;
  academicYear: string | null;
  slot: string | null;
  updatedAt?: Date;
}
