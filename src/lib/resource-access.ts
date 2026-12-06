export type RequesterIdentity =
  | { kind: 'user'; id: string }
  | { kind: 'guest'; id: string }
  | { kind: 'anonymous' }
  | { kind: 'invalid' };

export type UploadAccessResource = {
  uploaderId: string | null;
  status: string;
  visibility: string;
  deletedAt: Date | null;
};

export function validateAuthenticatedUserIdentity(
  sessionUserId: string,
  user: { id: string; disabled: boolean } | undefined,
): RequesterIdentity {
  if (!user || user.disabled || user.id !== sessionUserId) {
    return { kind: 'invalid' };
  }
  return { kind: 'user', id: user.id };
}

export function canReadUploadResource(
  resource: UploadAccessResource,
  identity: RequesterIdentity,
): boolean {
  if (
    identity.kind === 'invalid' ||
    resource.deletedAt ||
    resource.status !== 'APPROVED'
  ) {
    return false;
  }

  if (resource.visibility === 'PUBLIC') return true;
  return identity.kind === 'user' && identity.id === resource.uploaderId;
}
