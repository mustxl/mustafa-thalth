import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import process from 'node:process';

export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_MAX_FAILURES = 10;

let devEphemeralSessionSecret: string | null = null;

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

function isStatelessOrProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
}

function getSessionSigningSecret(): string | null {
  const configured = getValidEnvOverride(process.env.CONTROL_SESSION_SECRET, false);
  if (configured) return configured;
  if (isStatelessOrProductionRuntime()) return null;
  if (!devEphemeralSessionSecret) {
    devEphemeralSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return devEphemeralSessionSecret;
}

export function getMissingControlAuthEnvKeys(): string[] {
  const missing: string[] = [];
  if (!getValidEnvOverride(process.env.CONTROL_ADMIN_EMAIL, true)) {
    missing.push('CONTROL_ADMIN_EMAIL');
  }
  if (!getValidEnvOverride(process.env.CONTROL_PANEL_PASSWORD, false)) {
    missing.push('CONTROL_PANEL_PASSWORD');
  }
  if (isStatelessOrProductionRuntime() && !getValidEnvOverride(process.env.CONTROL_SESSION_SECRET, false)) {
    missing.push('CONTROL_SESSION_SECRET');
  }
  return missing;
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
  if (!envEmail) return false;
  return timingSafeSha256Equal(normalized, envEmail);
}

export async function verifyControlPassword(candidate: string): Promise<boolean> {
  if (!candidate || candidate.length > 256) return false;
  const envPass = getValidEnvOverride(process.env.CONTROL_PANEL_PASSWORD, false);
  if (!envPass) return false;
  return timingSafeSha256Equal(candidate, envPass);
}

export function issueControlSessionToken(): string | null {
  const signingSecret = getSessionSigningSecret();
  if (!signingSecret) return null;
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({ role: 'control_admin', iat: now, exp: now + SESSION_TTL_MS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', signingSecret)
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
  const signingSecret = getSessionSigningSecret();
  if (!signingSecret) return false;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= token.length - 1) return false;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', signingSecret)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const hmacMatches =
    sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf);

  if (!hmacMatches) {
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
