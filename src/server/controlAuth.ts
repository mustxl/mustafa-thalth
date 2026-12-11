import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { Buffer } from 'node:buffer';
import process from 'node:process';

const scryptAsync = promisify(crypto.scrypt);

const CONTROL_ADMIN_EMAIL_SALT = 'mustafa_chem_admin_email_v1';
const CONTROL_ADMIN_EMAIL_SCRYPT_HEX =
  'e19fcf7b8b21c688a54df4a32d2d8d612584849c1e5f49d3992b202b79e574d7f58bbae4346cbfea1bbac1f3111fe5fb08f7aa7ad9a16226370d05bbd39d09dd';
const CONTROL_PASS_SALT = 'mustafa_chem_ctrl_v1';
const CONTROL_PASS_SCRYPT_HEX =
  '364fbccc494f4ba055b50c6ed8d52d71046d6f97d66b006e9db3d9f2e5318ffe1f5ffe3c3099a0b5f2be5375dbbf763e1324ab11ca1282a8019f58697c26d4f6';

export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_MAX_FAILURES = 10;

export function getValidEnvOverride(raw: string | undefined, requireEmail = false): string | null {
  const val = raw?.trim();
  if (!val) return null;
  const lower = val.toLowerCase();
  if (lower === 'undefined' || lower === 'null' || lower === 'none' || val.startsWith('MY_')) {
    return null;
  }
  if (requireEmail && (!lower.includes('@') || !lower.includes('.'))) {
    return null;
  }
  return val;
}

const CONFIGURED_SESSION_SECRET = getValidEnvOverride(process.env.CONTROL_SESSION_SECRET, false);
const HAS_CONFIGURED_SESSION_SECRET = Boolean(CONFIGURED_SESSION_SECRET);
const SESSION_SIGNING_SECRET =
  CONFIGURED_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

if (process.env.NODE_ENV === 'production' && !HAS_CONFIGURED_SESSION_SECRET) {
  console.warn(
    '[controlAuth] CONTROL_SESSION_SECRET is not set in production; using ephemeral runtime signing key.'
  );
}

// Note: Serverless instances are stateless; in-memory brute-force tracking protects each warm instance.
const loginAttempts = new Map<string, { failures: number; resetAt: number }>();

function timingSafeSha256Equal(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export async function verifyControlAdminEmail(candidate: string): Promise<boolean> {
  const normalized = candidate.trim().toLowerCase();
  if (!normalized || normalized.length > 254) return false;
  const envEmail = getValidEnvOverride(process.env.CONTROL_ADMIN_EMAIL, true)?.toLowerCase();
  if (envEmail) {
    return timingSafeSha256Equal(normalized, envEmail);
  }
  const derived = (await scryptAsync(normalized, CONTROL_ADMIN_EMAIL_SALT, 64)) as Buffer;
  const expected = Buffer.from(CONTROL_ADMIN_EMAIL_SCRYPT_HEX, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

export async function verifyControlPassword(candidate: string): Promise<boolean> {
  if (!candidate || candidate.length > 256) return false;
  const envPass = getValidEnvOverride(process.env.CONTROL_PANEL_PASSWORD, false);
  if (envPass) {
    return timingSafeSha256Equal(candidate, envPass);
  }
  const derived = (await scryptAsync(candidate, CONTROL_PASS_SALT, 64)) as Buffer;
  const expected = Buffer.from(CONTROL_PASS_SCRYPT_HEX, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

export function issueControlSessionToken(): string {
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({ role: 'control_admin', iat: now, exp: now + SESSION_TTL_MS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function extractBearerToken(authHeader: string | string[] | undefined): string | null {
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (typeof raw !== 'string') return null;
  const match = raw.match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  return match?.[1] ?? null;
}

export function verifyControlSessionToken(token: string | null): boolean {
  if (!token) return false;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= token.length - 1) return false;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const hmacMatches =
    sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);

  if (!hmacMatches) {
    if (!HAS_CONFIGURED_SESSION_SECRET && sig.length === expectedSig.length) {
      console.warn(
        '[controlAuth] Ephemeral session secret mismatch across serverless instances; set CONTROL_SESSION_SECRET in env vars.'
      );
    }
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: unknown;
      iat?: unknown;
      exp?: unknown;
    };
    const now = Date.now();
    return (
      parsed.role === 'control_admin' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > now &&
      typeof parsed.iat === 'number' &&
      parsed.iat <= now + 60_000
    );
  } catch {
    return false;
  }
}

function firstForwardedIp(header: string | string[] | undefined): string | null {
  if (typeof header === 'string' && header.trim()) {
    return header.split(',')[0]?.trim() || null;
  }
  if (Array.isArray(header) && header[0]) {
    return header[0].split(',')[0]?.trim() || null;
  }
  return null;
}

export function extractClientIp(
  reqIp: string | undefined,
  headersOrForwarded:
    | string
    | string[]
    | Record<string, string | string[] | undefined>
    | undefined,
  remoteAddress: string | undefined
): string {
  if (reqIp && reqIp.trim()) return reqIp.trim();
  if (
    headersOrForwarded &&
    typeof headersOrForwarded === 'object' &&
    !Array.isArray(headersOrForwarded)
  ) {
    return (
      firstForwardedIp(headersOrForwarded['x-vercel-forwarded-for']) ||
      firstForwardedIp(headersOrForwarded['x-forwarded-for']) ||
      remoteAddress ||
      'unknown'
    );
  }
  return firstForwardedIp(headersOrForwarded) || remoteAddress || 'unknown';
}

export function isLoginRateLimited(ip: string, now = Date.now()): boolean {
  const record = loginAttempts.get(ip);
  if (!record) return false;
  if (record.resetAt <= now) {
    loginAttempts.delete(ip);
    return false;
  }
  return record.failures >= LOGIN_MAX_FAILURES;
}

export function recordFailedLoginAttempt(ip: string, now = Date.now()): void {
  const record = loginAttempts.get(ip);
  const nextRecord =
    record && record.resetAt > now
      ? { failures: record.failures + 1, resetAt: record.resetAt }
      : { failures: 1, resetAt: now + LOGIN_WINDOW_MS };
  loginAttempts.set(ip, nextRecord);
  if (loginAttempts.size > 5000) {
    for (const [key, value] of loginAttempts.entries()) {
      if (value.resetAt <= now) loginAttempts.delete(key);
    }
  }
}

export function clearLoginAttempts(ip: string): void {
  loginAttempts.delete(ip);
}
