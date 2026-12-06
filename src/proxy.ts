import { NextResponse, type NextRequest } from 'next/server';
import {
  createGuestIdentityToken,
  GUEST_COOKIE_NAME,
  GUEST_IDENTITY_MAX_AGE,
  getGuestIdentity,
} from '@/lib/guest-identity';

export async function proxy(request: NextRequest) {
  const secret = process.env.AUTH_SECRET;
  if (
    !secret ||
    (await getGuestIdentity(request, secret))
  ) {
    return NextResponse.next();
  }

  const { token } = await createGuestIdentityToken(secret);
  const response = NextResponse.next();
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('CDN-Cache-Control', 'no-store');
  response.headers.set('Cloudflare-CDN-Cache-Control', 'no-store');
  response.cookies.set(GUEST_COOKIE_NAME, token, {
    httpOnly: true,
    secure:
      process.env.NODE_ENV === 'production' ||
      request.nextUrl.protocol === 'https:',
    sameSite: 'lax',
    path: '/',
    maxAge: GUEST_IDENTITY_MAX_AGE,
  });
  return response;
}

export const config = {
  matcher: ['/((?!api/auth|_next/static|_next/image|favicon.ico).*)'],
};
