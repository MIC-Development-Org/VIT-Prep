import { decode, encode } from 'next-auth/jwt';
import { randomUUID } from 'node:crypto';

export const GUEST_COOKIE_NAME = 'vitprep-guest';
export const GUEST_IDENTITY_MAX_AGE = 30 * 24 * 60 * 60;

const GUEST_IDENTITY_SALT = 'vitprep-guest-identity';
const GUEST_ID_PATTERN =
  /^guest:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type GuestToken = {
  kind?: unknown;
  sub?: unknown;
};

function getCookieValue(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;

  for (const cookie of cookieHeader.split(';')) {
    const separator = cookie.indexOf('=');
    if (separator < 0 || cookie.slice(0, separator).trim() !== name) continue;
    return cookie.slice(separator + 1).trim();
  }
  return null;
}

export async function createGuestIdentityToken(secret: string) {
  const id = `guest:${randomUUID()}`;
  const token = await encode({
    token: { kind: 'guest', sub: id },
    secret,
    salt: GUEST_IDENTITY_SALT,
    maxAge: GUEST_IDENTITY_MAX_AGE,
  });
  return { id, token };
}

export async function getGuestIdentity(
  request: Request,
  secret: string | undefined,
): Promise<string | null> {
  const token = getCookieValue(request, GUEST_COOKIE_NAME);
  if (!token || token.length > 4096 || !secret) return null;

  try {
    const identity = await decode<GuestToken>({
      token,
      secret,
      salt: GUEST_IDENTITY_SALT,
    });
    if (
      identity?.kind !== 'guest' ||
      typeof identity.sub !== 'string' ||
      !GUEST_ID_PATTERN.test(identity.sub)
    ) {
      return null;
    }
    return identity.sub;
  } catch {
    return null;
  }
}
