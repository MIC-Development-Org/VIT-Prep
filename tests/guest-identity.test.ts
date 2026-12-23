import assert from 'node:assert/strict';
import test from 'node:test';
import { encode } from 'next-auth/jwt';
import {
  createGuestIdentityToken,
  GUEST_COOKIE_NAME,
  getGuestIdentity,
} from '../src/lib/guest-identity';
import { canReadUploadResource } from '../src/lib/resource-access';

const secret = 'guest-identity-test-secret-long-enough-for-authjs';
const cookieRequest = (value: string) =>
  new Request('https://app.test/', {
    headers: { Cookie: `${GUEST_COOKIE_NAME}=${value}` },
  });

test('guest identities are encrypted, cookie-scoped, and validated', async () => {
  const guest = await createGuestIdentityToken(secret);
  const request = cookieRequest(guest.token);

  assert.match(guest.id, /^guest:/);
  assert.equal(await getGuestIdentity(request, secret), guest.id);
  assert.equal(await getGuestIdentity(request, undefined), null);
});

test('invalid, expired, and non-guest identities are rejected', async () => {
  assert.equal(await getGuestIdentity(cookieRequest('malformed'), secret), null);

  const userToken = await encode({
    token: {
      kind: 'user',
      sub: 'application-user',
    },
    secret,
    salt: 'vitprep-guest-identity',
    maxAge: 60,
  });
  assert.equal(await getGuestIdentity(cookieRequest(userToken), secret), null);

  const expiredToken = await encode({
    token: {
      kind: 'guest',
      sub: 'guest:9d4c0af0-2222-4222-8222-123456789abc',
    },
    secret,
    salt: 'vitprep-guest-identity',
    maxAge: -60,
  });
  assert.equal(await getGuestIdentity(cookieRequest(expiredToken), secret), null);
});

test('role claims in a valid guest token do not authorize a private upload', async () => {
  const guestId = 'guest:9d4c0af0-2222-4222-8222-123456789abc';
  const token = await encode({
    token: {
      kind: 'guest',
      sub: guestId,
      role: 'admin',
      permissions: ['read:any'],
    },
    secret,
    salt: 'vitprep-guest-identity',
    maxAge: 60,
  });
  const validatedId = await getGuestIdentity(cookieRequest(token), secret);

  assert.equal(validatedId, guestId);
  assert.ok(validatedId);
  assert.equal(
    canReadUploadResource(
      {
        uploaderId: 'owner-user',
        status: 'APPROVED',
        visibility: 'PRIVATE',
        deletedAt: null,
      },
      { kind: 'guest', id: validatedId },
    ),
    false,
  );
});
