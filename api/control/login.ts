import {
  clearLoginAttempts,
  extractClientIp,
  isLoginRateLimited,
  issueControlSessionToken,
  recordFailedLoginAttempt,
  verifyControlAdminEmail,
  verifyControlPassword,
} from '../../src/server/controlAuth';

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

  const ip = extractClientIp(undefined, req.headers['x-forwarded-for'], req.socket?.remoteAddress);

  if (isLoginRateLimited(ip)) {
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

  clearLoginAttempts(ip);
  res.status(200).json({ token: issueControlSessionToken() });
}
