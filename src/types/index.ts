export type UserRole = 'student' | 'contributor' | 'moderator' | 'admin';

export type ResourceType = 'Notes' | 'PPT' | 'Tutorial Sheet' | 'PYQ';

export type ResourceStatus =
  | 'DFT'
  | 'PND'
  | 'APR'
  | 'REJ'
  | 'CHG'
  | 'WDR'
  | 'ARC'
  | 'DEL';

export type FileFormat =
  | 'pdf'
  | 'doc'
  | 'docx'
  | 'ppt'
  | 'pptx'
  | 'xls'
  | 'xlsx'
  | 'odt'
  | 'odp'
  | 'ods'
  | 'image';

export type OfficePreviewFormat = 'docx' | 'pptx' | 'xlsx' | 'odt' | 'odp' | 'ods';
export type ThemeMode = 'dark' | 'light';

export type ResourceSource = 'mongodb-b2' | 'mongodb-dropbox';
export type LegacyResourceSource = 'mock' | 's3' | 'postgres-b2';
export type ResourceSourceTag = ResourceSource | LegacyResourceSource;
export type ResourceSourceFilter =
  | 'all'
  | ResourceSource
  | LegacyResourceSource;

export interface ResourceReference {
  source: ResourceSource;
  resourceId: string;
}


export interface SubjectModule {
  id: string;
  moduleNumber: number;
  title: string;
  topics: string[];
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  semester: number;
  credits: number;
  department: string;
  description: string;
  modules: SubjectModule[];
  source?: ResourceSource;
}

export interface Resource {
  id: string;
  title: string;
  description: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  moduleNumber: number;
  resourceType: ResourceType;
  academicYear?: string; // e.g. "Fall 2024-25 FAT", "Winter 2023-24 CAT-2"
  slot?: string; // e.g. "A1 + TA1"
  uploaderName: string;
  uploaderRegNo: string;
  uploaderEmail: string;
  createdAt: string;
  fileFormat: FileFormat;
  fileSize: string; // e.g. "4.2 MB"
  fileUrl: string;
  downloadCount: number;
  status: ResourceStatus;
  isVerified: boolean;
  isMine?: boolean;
  canPreview?: boolean;
  canDownload?: boolean;
  canReview?: boolean;
  canClaimReview?: boolean;
  canAssignReviewer?: boolean;
  canManageReviewers?: boolean;
  canRequestReviewer?: boolean;
  source?: ResourceSourceTag;
  hasPendingReviewerRequest?: boolean;
  pendingReviewerRequestId?: string;
  pendingReviewerRequestName?: string;
  activeReviewerName?: string;
  currentVersion?: number;
  moderatorNotes?: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface ModerationLog {
  id: string;
  resourceId: string;
  resourceTitle: string;
  action: string;
  moderatorName: string;
  timestamp: string;
  reason?: string;
  source?: ResourceSource;
}

export interface ReviewInvitation {
  id: string;
  resourceId: string;
  title: string;
  subjectCode: string;
  moduleNumber: number;
  invitedAt: string | null;
  source?: ResourceSource;
}

export interface ResourceReviewEvent {
  id: string;
  eventType: string;
  actorName: string | null;
  targetUserName: string | null;
  fromStatus: ResourceStatus | null;
  toStatus: ResourceStatus | null;
  resourceVersion: number;
  comment: string | null;
  createdAt: string;
}

export interface UserReport {
  id: string;
  resourceId: string;
  resourceTitle: string;
  reason: 'INCORRECT_CONTENT' | 'DUPLICATE' | 'INAPPROPRIATE' | 'WRONG_TAGGING';
  notes: string;
  reportedBy: string;
  timestamp: string;
  resolved: boolean;
  source?: ResourceSource;
}
