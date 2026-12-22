import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { OAuth2Client } from 'google-auth-library';

export const ALLOWED_ADMIN_EMAIL = 'parasmakhe666@gmail.com';
export const SESSION_COOKIE_NAME = 'admin_session';
export const OAUTH_STATE_COOKIE_NAME = 'oauth_state';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const FALLBACK_RUNTIME_SECRET = crypto.randomBytes(32).toString('hex');

export interface AdminSession {
  email: string;
  name: string;
  picture?: string;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  adminUser?: AdminSession;
}

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured !== 'replace_with_a_long_random_secret_string') {
    return configured;
  }
  return FALLBACK_RUNTIME_SECRET;
}

export function isOAuthConfigured(): boolean {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return Boolean(
    id &&
      secret &&
      !id.startsWith('your_google_client_id') &&
      !secret.startsWith('your_google_client_secret')
  );
}

export function getRedirectUri(req: Request): string {
  const configuredUrl = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (configuredUrl) {
    return `${configuredUrl}/api/auth/google/callback`;
  }
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol;
  const host = req.get('host');
  return `${proto}://${host}/api/auth/google/callback`;
}

export function createOAuthClient(redirectUri: string): OAuth2Client {
  return new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID?.trim(),
    process.env.GOOGLE_CLIENT_SECRET?.trim(),
    redirectUri
  );
}

function signValue(payloadB64: string, secret = getSessionSecret()): string {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function createSessionToken(session: AdminSession, secret = getSessionSecret()): string {
  const payloadB64 = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const sig = signValue(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string | undefined, secret = getSessionSecret()): AdminSession | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = signValue(payloadB64, secret);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as AdminSession;
    if (!parsed || typeof parsed.email !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isAllowedAdminEmail(email: string | undefined | null): boolean {
  return typeof email === 'string' && email.trim().toLowerCase() === ALLOWED_ADMIN_EMAIL;
}

export function createSignedState(state: string): string {
  const sig = signValue(state);
  return `${state}.${sig}`;
}

export function verifySignedState(cookieVal: string | undefined, queryState: string | undefined): boolean {
  if (!cookieVal || !queryState) return false;
  const parts = cookieVal.split('.');
  if (parts.length !== 2) return false;
  const [state, sig] = parts;
  if (!state || !sig) return false;

  const expectedSig = signValue(state);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  const stateBuf = Buffer.from(state);
  const queryBuf = Buffer.from(queryState);
  return stateBuf.length === queryBuf.length && crypto.timingSafeEqual(stateBuf, queryBuf);
}

export function buildAdminSessionCookieOptions(req: Request) {
  const isSecure =
    req.secure ||
    (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() === 'https' ||
    (process.env.APP_URL?.startsWith('https://') ?? false);
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isSecure,
    path: '/',
    maxAge: SESSION_TTL_MS,
  };
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
    return;
  }
  if (!isAllowedAdminEmail(session.email)) {
    res.status(403).json({ error: 'Forbidden: Only the authorized admin account can access this resource.' });
    return;
  }
  req.adminUser = session;
  next();
}
