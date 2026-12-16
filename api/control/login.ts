import { Buffer } from 'node:buffer';
import {
  clearLoginAttempts,
  extractBearerToken,
  extractClientIp,
  getMissingControlAuthEnvKeys,
  isLoginRateLimited,
  issueControlSessionToken,
  recordFailedLoginAttempt,
  verifyControlAdminEmail,
  verifyControlPassword,
  verifyControlSessionToken,
} from '../../src/server/controlAuth.js';

interface VercelReq {
  method?: string;
  body?: { action?: unknown; email?: unknown; password?: unknown } | string | Buffer;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (payload: unknown) => void;
}

function parseRequestBody(
  rawBody: VercelReq['body']
): { tooLarge: boolean; data: { action?: unknown; email?: unknown; password?: unknown } } {
  if (Buffer.isBuffer(rawBody)) {
    if (rawBody.length > 131072) return { tooLarge: true, data: {} };
    try {
      return {
        tooLarge: false,
        data: JSON.parse(rawBody.toString('utf8')) as {
          action?: unknown;
          email?: unknown;
          password?: unknown;
        },
      };
    } catch {
      return { tooLarge: false, data: {} };
    }
  }
  if (typeof rawBody === 'string') {
    if (rawBody.length > 131072) return { tooLarge: true, data: {} };
    try {
      return {
        tooLarge: false,
        data: JSON.parse(rawBody) as {
          action?: unknown;
          email?: unknown;
          password?: unknown;
        },
      };
    } catch {
      return { tooLarge: false, data: {} };
    }
  }
  if (rawBody && typeof rawBody === 'object') {
    return { tooLarge: false, data: rawBody };
  }
  return { tooLarge: false, data: {} };
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const missingEnvKeys = getMissingControlAuthEnvKeys();
    if (missingEnvKeys.length > 0) {
      res.status(503).json({
        error: `إعدادات دخول المشرف غير مكتملة على الخادم. يرجى ضبط المتغيرات التالية: ${missingEnvKeys.join('، ')}.`,
      });
      return;
    }

    const headers = req.headers ?? {};
    const ip = extractClientIp(undefined, headers, req.socket?.remoteAddress);
    if (isLoginRateLimited(ip)) {
      res.status(429).json({
        error: 'تم تجاوز عدد المحاولات المسموح به. يرجى المحاولة لاحقاً.',
      });
      return;
    }

    const parsed = parseRequestBody(req.body);
    if (parsed.tooLarge) {
      res.status(413).json({ error: 'حجم الطلب كبير جداً.' });
      return;
    }

    const bodyObj = parsed.data;
    const action = typeof bodyObj.action === 'string' ? bodyObj.action : 'login';
    const email = typeof bodyObj.email === 'string' ? bodyObj.email : '';

    if (action === 'verify-admin-email') {
      const sessionToken = extractBearerToken(headers['authorization']);
      if (!verifyControlSessionToken(sessionToken)) {
        res.status(401).json({
          authorized: false,
          error: 'جلسة المشرف غير صالحة أو منتهية. يرجى تسجيل الدخول مجدداً.',
        });
        return;
      }

      const authorized = await verifyControlAdminEmail(email);
      if (!authorized) {
        recordFailedLoginAttempt(ip);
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
      recordFailedLoginAttempt(ip);
      res.status(401).json({
        error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
      });
      return;
    }

    const token = issueControlSessionToken();
    if (!token) {
      res.status(503).json({
        error: 'تعذر إصدار جلسة المشرف لعدم توفر مفتاح التوقيع على الخادم.',
      });
      return;
    }

    clearLoginAttempts(ip);
    res.status(200).json({ token });
  } catch (error) {
    const errName = error instanceof Error ? error.name : 'UnknownError';
    console.error(`[api/control/login] Unexpected error (${errName})`);
    res.status(500).json({
      error: 'حدث خطأ غير متوقع أثناء التحقق. يرجى المحاولة لاحقاً.',
    });
  }
}
