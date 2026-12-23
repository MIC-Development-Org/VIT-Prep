export type UserRole = 'student' | 'contributor' | 'moderator' | 'admin';
export type ResourceStatus =
  | 'DFT'
  | 'PND'
  | 'APR'
  | 'REJ'
  | 'CHG'
  | 'WDR'
  | 'ARC'
  | 'DEL';
export type ResourceVisibility = 'UNP' | 'PUB';
export type ResourceOperation =
  | 'VM'
  | 'PV'
  | 'DW'
  | 'ED'
  | 'RF'
  | 'DL'
  | 'RS'
  | 'AP'
  | 'RJ'
  | 'RC'
  | 'WD'
  | 'AS'
  | 'CL'
  | 'AC'
  | 'DC'
  | 'CM'
  | 'VR'
  | 'RP'
  | 'FL'
  | 'ARC';

export type RequesterIdentity =
  | { kind: 'user'; id: string; role: UserRole }
  | { kind: 'guest'; id: string }
  | { kind: 'anonymous' }
  | { kind: 'invalid' };

export type UploadAccessResource = {
  id?: string;
  uploaderId: string | null;
  status: string;
  visibility: string;
  deletedAt: Date | null;
};

export type ResourcePolicyContext = {
  activeReviewer?: boolean;
  hasActiveAssignment?: boolean;
  hasWithdrawalRequest?: boolean;
};

const VALID_ROLES = new Set<UserRole>([
  'student',
  'contributor',
  'moderator',
  'admin',
]);
const PUBLISHED_STATUSES = new Set(['APR', 'ARC']);
const UNPUBLISHED_STATUSES = new Set(['DFT', 'PND', 'REJ', 'CHG', 'WDR']);

export function validateAuthenticatedUserIdentity(
  sessionUserId: string,
  user: { id: string; disabled: boolean; role: string } | undefined,
): RequesterIdentity {
  if (
    !user ||
    user.disabled ||
    user.id !== sessionUserId ||
    !VALID_ROLES.has(user.role as UserRole)
  ) {
    return { kind: 'invalid' };
  }
  return { kind: 'user', id: user.id, role: user.role as UserRole };
}

function isValidPublicationState(resource: UploadAccessResource) {
  return (
    (PUBLISHED_STATUSES.has(resource.status) &&
      resource.visibility === 'PUB') ||
    (UNPUBLISHED_STATUSES.has(resource.status) &&
      resource.visibility === 'UNP')
  );
}

function isAuthenticated(identity: RequesterIdentity) {
  return identity.kind === 'user' || identity.kind === 'guest';
}

function isModerator(identity: RequesterIdentity) {
  return (
    identity.kind === 'user' &&
    (identity.role === 'moderator' || identity.role === 'admin')
  );
}

function isAdmin(identity: RequesterIdentity) {
  return identity.kind === 'user' && identity.role === 'admin';
}

function isOwner(resource: UploadAccessResource, identity: RequesterIdentity) {
  return identity.kind === 'user' && identity.id === resource.uploaderId;
}

export function canPerformResourceOperation(
  resource: UploadAccessResource,
  identity: RequesterIdentity,
  operation: ResourceOperation,
  context: ResourcePolicyContext = {},
): boolean {
  if (
    identity.kind === 'anonymous' ||
    identity.kind === 'invalid' ||
    resource.deletedAt ||
    resource.status === 'DEL' ||
    !isValidPublicationState(resource)
  ) {
    return false;
  }

  const owner = isOwner(resource, identity);
  const admin = isAdmin(identity);
  const moderator = isModerator(identity);
  const reviewer =
    identity.kind === 'user' && context.activeReviewer === true;
  const published =
    PUBLISHED_STATUSES.has(resource.status) &&
    resource.visibility === 'PUB';
  const ownerUnpublished = owner && UNPUBLISHED_STATUSES.has(resource.status);
  const assignedReviewState =
    reviewer && ['PND', 'REJ', 'CHG'].includes(resource.status);

  if (operation === 'RP') return published && isAuthenticated(identity);

  switch (operation) {
    case 'VM':
      return (
        published ||
        ownerUnpublished ||
        admin ||
        (moderator && ['PND', 'REJ', 'CHG', 'WDR'].includes(resource.status)) ||
        assignedReviewState
      );
    case 'PV':
      return (
        published ||
        ownerUnpublished ||
        admin ||
        assignedReviewState
      );
    case 'DW':
      return (
        published ||
        admin ||
        (owner && resource.status === 'DFT')
      );
    case 'ED':
      return (
        admin ||
        (owner && ['DFT', 'CHG'].includes(resource.status)) ||
        (moderator && resource.status === 'APR')
      );
    case 'RF':
      return (
        (owner && resource.status === 'CHG') ||
        (admin && ['DFT', 'CHG'].includes(resource.status))
      );
    case 'DL':
      return (
        (owner && ['DFT', 'REJ', 'CHG'].includes(resource.status)) ||
        (moderator &&
          ['DFT', 'PND', 'APR', 'REJ', 'CHG', 'ARC'].includes(resource.status))
      );
    case 'RS':
      return (
        (owner && resource.status === 'WDR') ||
        (admin && resource.status === 'WDR') ||
        (moderator && resource.status === 'ARC')
      );
    case 'AP':
    case 'RJ':
    case 'RC':
      return (
        resource.status === 'PND' &&
        !owner &&
        (admin || reviewer)
      );
    case 'WD':
      return (
        (admin && ['DFT', 'CHG'].includes(resource.status)) ||
        (owner &&
          ['DFT', 'CHG'].includes(resource.status)) ||
        (owner &&
          resource.status === 'PND' &&
          context.hasActiveAssignment !== true)
      );
    case 'AS':
      return (
        resource.status === 'PND' &&
        context.hasActiveAssignment !== true &&
        (moderator || owner)
      );
    case 'CL':
      return (
        resource.status === 'PND' &&
        moderator &&
        !owner &&
        context.hasActiveAssignment !== true
      );
    case 'AC':
    case 'DC':
      return identity.kind === 'user' && resource.status === 'PND';
    case 'CM':
      return (
        owner ||
        admin ||
        (resource.status !== 'DEL' && context.activeReviewer === true)
      );
    case 'VR':
      return owner || admin || reviewer;
    case 'FL':
      return moderator && published;
    case 'ARC':
      return moderator && resource.status === 'APR';
    default:
      return false;
  }
}

export function canReadUploadResource(
  resource: UploadAccessResource,
  identity: RequesterIdentity,
): boolean {
  return canPerformResourceOperation(resource, identity, 'PV');
}

const TRANSITION_OPERATION: Record<string, ResourceOperation> = {
  'DFT:PND': 'CL',
  'DFT:WDR': 'WD',
  'DFT:DEL': 'DL',
  'PND:APR': 'AP',
  'PND:REJ': 'RJ',
  'PND:CHG': 'RC',
  'PND:WDR': 'WD',
  'PND:DEL': 'DL',
  'APR:CHG': 'FL',
  'APR:ARC': 'ARC',
  'APR:DEL': 'DL',
  'REJ:DEL': 'DL',
  'CHG:PND': 'CL',
  'CHG:WDR': 'WD',
  'CHG:DEL': 'DL',
  'WDR:DFT': 'RS',
  'ARC:APR': 'RS',
  'ARC:DEL': 'DL',
};

export function canTransitionResource(
  resource: UploadAccessResource,
  identity: RequesterIdentity,
  nextStatus: ResourceStatus,
  context: ResourcePolicyContext = {},
): boolean {
  if (resource.status === 'PND' && nextStatus === 'WDR') {
    return (
      (isOwner(resource, identity) && context.hasActiveAssignment !== true) ||
      (isModerator(identity) &&
        !isOwner(resource, identity) &&
        context.hasWithdrawalRequest === true)
    );
  }
  const operation = TRANSITION_OPERATION[`${resource.status}:${nextStatus}`];
  if (!operation) return false;
  if (resource.status === 'DFT' && nextStatus === 'PND') {
    return isOwner(resource, identity) || isAdmin(identity);
  }
  if (operation === 'CL' && resource.status === 'CHG') {
    return (
      isOwner(resource, identity) ||
      isAdmin(identity)
    );
  }
  return canPerformResourceOperation(resource, identity, operation, context);
}
