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

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;

function getValidEnvOverride(raw: string | undefined, requireEmail = false): string | null {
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

const SESSION_SIGNING_SECRET =
  getValidEnvOverride(process.env.CONTROL_SESSION_SECRET, false) ||
  crypto.randomBytes(32).toString('hex');

const loginAttempts = new Map<string, { failures: number; resetAt: number }>();

function timingSafeSha256Equal(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function verifyControlAdminEmail(candidate: string): Promise<boolean> {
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

async function verifyControlPassword(candidate: string): Promise<boolean> {
  if (!candidate || candidate.length > 256) return false;
  const envPass = getValidEnvOverride(process.env.CONTROL_PANEL_PASSWORD, false);
  if (envPass) {
    return timingSafeSha256Equal(candidate, envPass);
  }
  const derived = (await scryptAsync(candidate, CONTROL_PASS_SALT, 64)) as Buffer;
  const expected = Buffer.from(CONTROL_PASS_SCRYPT_HEX, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function issueControlSessionToken(): string {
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

function extractClientIp(
  forwardedForHeader: string | string[] | undefined,
  remoteAddress: string | undefined
): string {
  if (typeof forwardedForHeader === 'string' && forwardedForHeader.trim()) {
    return forwardedForHeader.split(',')[0]?.trim() || 'unknown';
  }
  if (Array.isArray(forwardedForHeader) && forwardedForHeader[0]) {
    return forwardedForHeader[0].split(',')[0]?.trim() || 'unknown';
  }
  return remoteAddress || 'unknown';
}

interface VercelReq {
  method?: string;
  body?: { action?: unknown; email?: unknown; password?: unknown } | string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (payload: unknown) => void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const ip = extractClientIp(req.headers['x-forwarded-for'], req.socket?.remoteAddress);
  const now = Date.now();
  const record = loginAttempts.get(ip);
  if (record && record.resetAt > now && record.failures >= LOGIN_MAX_FAILURES) {
    res.status(429).json({
      error: 'تم تجاوز عدد المحاولات المسموح به. يرجى المحاولة لاحقاً.',
    });
    return;
  }

  let bodyObj: { action?: unknown; email?: unknown; password?: unknown } = {};
  if (typeof req.body === 'string') {
    try {
      bodyObj = JSON.parse(req.body) as { action?: unknown; email?: unknown; password?: unknown };
    } catch {
      bodyObj = {};
    }
  } else if (req.body && typeof req.body === 'object') {
    bodyObj = req.body;
  }

  const action = typeof bodyObj.action === 'string' ? bodyObj.action : 'login';
  const email = typeof bodyObj.email === 'string' ? bodyObj.email : '';

  if (action === 'verify-admin-email') {
    const authorized = await verifyControlAdminEmail(email);
    if (!authorized) {
      loginAttempts.set(
        ip,
        record && record.resetAt > now
          ? { failures: record.failures + 1, resetAt: record.resetAt }
          : { failures: 1, resetAt: now + LOGIN_WINDOW_MS }
      );
      res.status(403).json({
        authorized: false,
        error: 'هذا البريد الإلكتروني غير مخوّل للدخول إلى قسم التحكم.',
      });
      return;
    }
    res.status(200).json({ authorized: true });
    return;
  }

  const password = typeof bodyObj.password === 'string' ? bodyObj.password : '';
  const [emailOk, passwordOk] = await Promise.all([
    verifyControlAdminEmail(email),
    verifyControlPassword(password),
  ]);

  if (!emailOk || !passwordOk) {
    loginAttempts.set(
      ip,
      record && record.resetAt > now
        ? { failures: record.failures + 1, resetAt: record.resetAt }
        : { failures: 1, resetAt: now + LOGIN_WINDOW_MS }
    );
    res.status(401).json({
      error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    });
    return;
  }

  loginAttempts.delete(ip);
  res.status(200).json({ token: issueControlSessionToken() });
}
