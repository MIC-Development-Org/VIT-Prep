import type {
  FileFormat,
  ResourceStatus,
  ResourceType,
} from '@/types';

export interface SecondaryResourceRecord {
  _id: string;
  source: 'mongodb-dropbox';
  title: string;
  description: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  moduleNumber: number;
  resourceType: ResourceType;
  academicYear?: string;
  slot?: string;
  uploaderId: string;
  uploaderName: string;
  uploaderEmail: string;
  uploaderRegNo: string;
  dropboxPath: string;
  contentType: string;
  contentLength: number;
  fileFormat: FileFormat;
  status: ResourceStatus;
  visibility: 'UNP' | 'PUB';
  deletedAt: string | null;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  activeReviewerId?: string;
  activeReviewerName?: string;
  moderatorNotes?: string;
}
