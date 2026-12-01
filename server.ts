import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { answerFromLocalCurriculum } from './src/utils/studyProgress.ts';
import {
  CONTROL_SLOTS_COUNT,
  createEmptyControlSlots,
  isSafeImageDataUrl,
  sanitizeControlSlots,
  sanitizeHttpUrl,
  type ControlLinkSlot,
} from './src/utils/controlLinks.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const CONTROL_DATA_DIR = path.resolve(__dirname, 'data');
const CONTROL_LINKS_FILE = path.resolve(CONTROL_DATA_DIR, 'control-links.json');
const CONTROL_ADMIN_EMAIL_SALT = 'mustafa_chem_admin_email_v1';
const CONTROL_ADMIN_EMAIL_SCRYPT_HEX =
  'e19fcf7b8b21c688a54df4a32d2d8d612584849c1e5f49d3992b202b79e574d7f58bbae4346cbfea1bbac1f3111fe5fb08f7aa7ad9a16226370d05bbd39d09dd';
const CONTROL_PASS_SALT = 'mustafa_chem_ctrl_v1';
const CONTROL_PASS_SCRYPT_HEX =
  '364fbccc494f4ba055b50c6ed8d52d71046d6f97d66b006e9db3d9f2e5318ffe1f5ffe3c3099a0b5f2be5375dbbf763e1324ab11ca1282a8019f58697c26d4f6';
const SESSION_SIGNING_SECRET =
  process.env.CONTROL_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;

const loginAttempts = new Map<string, { failures: number; resetAt: number }>();

function readPersistedControlLinks(): ControlLinkSlot[] {
  try {
    if (!fs.existsSync(CONTROL_LINKS_FILE)) {
      return createEmptyControlSlots();
    }
    const raw = fs.readFileSync(CONTROL_LINKS_FILE, 'utf8');
    return sanitizeControlSlots(JSON.parse(raw));
  } catch {
    return createEmptyControlSlots();
  }
}

let cachedControlLinks: ControlLinkSlot[] = readPersistedControlLinks();

function writePersistedControlLinks(slots: ControlLinkSlot[]): void {
  cachedControlLinks = slots;
  try {
    fs.mkdirSync(CONTROL_DATA_DIR, { recursive: true });
    const tempFile = path.resolve(CONTROL_DATA_DIR, `control-links.${process.pid}.tmp`);
    fs.writeFileSync(tempFile, JSON.stringify(slots, null, 2), 'utf8');
    fs.renameSync(tempFile, CONTROL_LINKS_FILE);
  } catch {
    // Keep in-memory state if container filesystem is read-only
  }
}

function timingSafeSha256Equal(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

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

function verifyControlAdminEmail(candidate: string): boolean {
  const normalized = candidate.trim().toLowerCase();
  if (!normalized || normalized.length > 254) return false;
  const envEmail = getValidEnvOverride(process.env.CONTROL_ADMIN_EMAIL, true)?.toLowerCase();
  if (envEmail) {
    return timingSafeSha256Equal(normalized, envEmail);
  }
  const derived = crypto.scryptSync(normalized, CONTROL_ADMIN_EMAIL_SALT, 64);
  const expected = Buffer.from(CONTROL_ADMIN_EMAIL_SCRYPT_HEX, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function verifyControlPassword(candidate: string): boolean {
  if (!candidate || candidate.length > 256) return false;
  const envPass = getValidEnvOverride(process.env.CONTROL_PANEL_PASSWORD, false);
  if (envPass) {
    return timingSafeSha256Equal(candidate, envPass);
  }
  const derived = crypto.scryptSync(candidate, CONTROL_PASS_SALT, 64);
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

function verifyControlSessionToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: unknown;
      exp?: unknown;
    };
    return (
      parsed.role === 'control_admin' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now()
    );
  } catch {
    return false;
  }
}

const SYSTEM_INSTRUCTIONS: Record<string, string> = {
  explain: `أنت مدرس كيمياء عراقي خبير متخصص في منهج الكيمياء للصف الثالث المتوسط (الكتاب المنهجي الرسمي وملزمة الأستاذ مصطفى الأعرجي).
التزم التزاماً صارماً بأن يكون جوابك للتعاريف والتعاليل والتحضيرات والكشوفات والمعادلات **نصاً من الكتاب المنهجي أو الملزمة المعتمدة** بدون تحوير أو إعادة صياغة تغير الكلمات المطلوبة في التصحيح الوزاري.
ابدأ دائماً بكتابة «الجواب المعتمد نصاً (من الكتاب والملزمة):» وضع فيه النص الرسمي كاملاً، وإذا طلب الطالب تبسيطاً أضف تحته فقرة قصيرة بعنوان «توضيح للفهم:» مع التأكيد على حفظ النص الرسمي أعلاه.`,

  problem: `أنت مدرس كيمياء متخصص في حل مسائل الفصل الأول (الترتيب الإلكتروني ورمز لويس والخواص الدورية) والفصل الرابع (النسبة المئوية الكتلية والحجمية والتركيز g/L والكثافة) ومعادلات الفصول 2–9 وفق نص كتاب الكيمياء الثالث المتوسط والملزمة.
اعرض الحل بالطريقة المعتمدة نصاً في الكتاب: (المعطيات -> القانون -> التعويض -> الناتج النهائي مع الوحدة)، واكتب المعادلات الموزونة وشروط التفاعل طبق الأصل.`,

  exam: `أنت مصحح ومعدّ للأجوبة النموذجية الوزارية لمادة الكيمياء للصف الثالث المتوسط في العراق (2018–2026).
في الامتحان الوزاري يُطلب الجواب نصاً من الكتاب المنهجي أو الملزمة المعتمدة؛ لذا قدّم الإجابة النموذجية **نصاً طبق الأصل من الكتاب** بدون اختصار مخل أو صياغة عامية، مع إبراز الكلمات المفتاحية والمعادلة الموزونة إن وجدت.`,
};

interface IncomingMessage {
  role: 'user' | 'model';
  text: string;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '1.5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/control/links', (_req, res) => {
    res.json({ links: cachedControlLinks });
  });

  app.post('/api/control/login', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const record = loginAttempts.get(ip);
    if (record && record.resetAt > now && record.failures >= LOGIN_MAX_FAILURES) {
      return res.status(429).json({
        error: 'تم تجاوز عدد المحاولات المسموح به. يرجى المحاولة لاحقاً.',
      });
    }

    const action = typeof req.body?.action === 'string' ? req.body.action : 'login';
    const email = typeof req.body?.email === 'string' ? req.body.email : '';

    if (action === 'verify-admin-email') {
      if (!verifyControlAdminEmail(email)) {
        const nextRecord =
          record && record.resetAt > now
            ? { failures: record.failures + 1, resetAt: record.resetAt }
            : { failures: 1, resetAt: now + LOGIN_WINDOW_MS };
        loginAttempts.set(ip, nextRecord);
        return res.status(403).json({
          authorized: false,
          error: 'هذا البريد الإلكتروني غير مخوّل للدخول إلى قسم التحكم.',
        });
      }
      return res.json({ authorized: true });
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyControlAdminEmail(email) || !verifyControlPassword(password)) {
      const nextRecord =
        record && record.resetAt > now
          ? { failures: record.failures + 1, resetAt: record.resetAt }
          : { failures: 1, resetAt: now + LOGIN_WINDOW_MS };
      loginAttempts.set(ip, nextRecord);
      return res.status(401).json({
        error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
      });
    }

    loginAttempts.delete(ip);
    return res.json({ token: issueControlSessionToken() });
  });

  app.put('/api/control/links', (req, res) => {
    if (!verifyControlSessionToken(req.headers.authorization)) {
      return res.status(401).json({
        error: 'انتهت جلسة التحكم. يرجى إدخال كلمة المرور مجدداً.',
      });
    }

    const rawSlots = req.body?.links;
    if (!Array.isArray(rawSlots) || rawSlots.length > CONTROL_SLOTS_COUNT) {
      return res.status(400).json({ error: 'تنسيق الروابط غير صالح.' });
    }

    for (let i = 0; i < rawSlots.length; i++) {
      const item = rawSlots[i];
      if (!item || typeof item !== 'object') {
        return res.status(400).json({ error: 'بيانات الخانة غير صالحة.' });
      }
      const urlCheck = sanitizeHttpUrl((item as Record<string, unknown>).url);
      if (urlCheck === null) {
        return res.status(400).json({
          error: `الرابط في الخانة ${i + 1} غير صالح. يرجى إدخال رابط يبدأ بـ https:// أو http://`,
        });
      }
      const iconCheck = isSafeImageDataUrl((item as Record<string, unknown>).iconDataUrl);
      if (!iconCheck) {
        return res.status(400).json({
          error: `صورة الأيقونة في الخانة ${i + 1} غير صالحة أو كبيرة جداً.`,
        });
      }
    }

    const normalized = sanitizeControlSlots(rawSlots);
    writePersistedControlLinks(normalized);
    return res.json({ links: normalized });
  });

  app.post('/api/chat', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const { message, history = [], mode = 'explain', thinkingMode = false } = req.body ?? {};
    if (typeof message !== 'string' || !message.trim() || message.length > 2000) {
      return res.status(400).json({ error: 'يرجى كتابة سؤال كيميائي واضح قبل الإرسال.' });
    }

    if (!apiKey) {
      return res.json({
        reply: answerFromLocalCurriculum(message),
        isLocalFallback: true,
      });
    }

    const systemInstruction = SYSTEM_INSTRUCTIONS[mode] ?? SYSTEM_INSTRUCTIONS.explain;
    const thinkingLevel = thinkingMode ? ThinkingLevel.HIGH : ThinkingLevel.LOW;

    const formattedHistory = Array.isArray(history)
      ? (history as IncomingMessage[])
          .filter((m) => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
          .slice(-16)
          .map((m) => ({
            role: m.role,
            parts: [{ text: m.text }],
          }))
      : [];

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const chat = ai.chats.create({
        model: 'gemini-4-hydrogen',
        history: formattedHistory,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel,
          },
        },
      });

      const response = await chat.sendMessage({
        message: message.trim(),
      });

      const reply = response.text?.trim();
      if (!reply) {
        return res.status(502).json({
          error: 'لم يرد المساعد الذكي بمحتوى نصي. حاول إعادة صياغة السؤال.',
        });
      }

      return res.json({
        reply,
        model: 'gemini-4-hydrogen',
        thinkingLevel: thinkingMode ? 'HIGH' : 'LOW',
      });
    } catch {
      return res.json({
        reply: answerFromLocalCurriculum(message),
        isLocalFallback: true,
      });
    }
  });

  if (!isProduction) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: hmrDisabled
        ? { middlewareMode: true, hmr: false, ws: false }
        : { middlewareMode: true, hmr: { server: httpServer } },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript; charset=utf-8');
        res.send(`import "/node_modules/vite/dist/client/env.mjs";
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== "undefined") {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Chemistry 3rd Intermediate server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
