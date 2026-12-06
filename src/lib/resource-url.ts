const RESOURCE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isResourceId(value: string): boolean {
  return RESOURCE_ID_PATTERN.test(value);
}

export function resourceDownloadPath(
  resourceId: string,
  operation: 'PV' | 'DW' = 'PV',
): string {
  if (!isResourceId(resourceId)) {
    throw new Error('Resource ID is invalid.');
  }
  if (operation === 'DW') {
    return `/api/upload/download/${resourceId.toLowerCase()}?operation=DW`;
  }
  return `/api/upload/download/${resourceId.toLowerCase()}`;
}
