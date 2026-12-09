import type { ResourceReference, ResourceSource } from '@/types';

const RESOURCE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isResourceId(value: string): boolean {
  return RESOURCE_ID_PATTERN.test(value);
}

export function resourceDownloadPath(
  resourceId: string,
  operation: 'PV' | 'DW' = 'PV',
  source: ResourceSource = 'mongodb-b2',
): string {
  if (!isResourceId(resourceId)) {
    throw new Error('Resource ID is invalid.');
  }
  if (source === 'mongodb-dropbox') {
    return `/api/mongodb-dropbox/resources/${resourceId.toLowerCase()}/file?operation=${operation}`;
  }
  if (operation === 'DW') {
    return `/api/upload/download/${resourceId.toLowerCase()}?operation=DW`;
  }
  return `/api/upload/download/${resourceId.toLowerCase()}`;
}

export function resourceApiPath(
  reference: ResourceReference,
  suffix = '',
): string {
  if (!isResourceId(reference.resourceId)) {
    throw new Error('Resource ID is invalid.');
  }
  const base =
    reference.source === 'mongodb-b2'
      ? `/api/resources/${reference.resourceId.toLowerCase()}`
      : `/api/mongodb-dropbox/resources/${reference.resourceId.toLowerCase()}`;
  return `${base}${suffix}`;
}
