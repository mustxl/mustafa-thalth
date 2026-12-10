import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { answerFromLocalCurriculum } from './src/utils/studyProgress';
import {
  checkChatRateLimit,
  clearLoginAttempts,
  extractBearerToken,
  extractClientIp,
  isLoginRateLimited,
  issueControlSessionToken,
  recordFailedLoginAttempt,
  verifyControlAdminEmail,
  verifyControlPassword,
  verifyControlSessionToken,
} from './src/server/controlAuth';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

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
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use('/api/chat', express.json({ limit: '64kb' }));
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/control/login', async (req, res) => {
    const ip = extractClientIp(
      req.ip,
      req.headers['x-forwarded-for'],
      req.socket.remoteAddress
    );
    if (isLoginRateLimited(ip)) {
      return res.status(429).json({
        error: 'تم تجاوز عدد المحاولات المسموح به. يرجى المحاولة لاحقاً.',
      });
    }

    const action = typeof req.body?.action === 'string' ? req.body.action : 'login';
    const email = typeof req.body?.email === 'string' ? req.body.email : '';

    if (action === 'verify-admin-email') {
      const sessionToken = extractBearerToken(req.headers.authorization);
      if (!verifyControlSessionToken(sessionToken)) {
        return res.status(401).json({
          authorized: false,
          error: 'جلسة المشرف غير صالحة أو منتهية. يرجى تسجيل الدخول مجدداً.',
        });
      }
      const authorized = await verifyControlAdminEmail(email);
      if (!authorized) {
        recordFailedLoginAttempt(ip);
        return res.status(403).json({
          authorized: false,
          error: 'هذا البريد الإلكتروني غير مخوّل للدخول إلى قسم التحكم.',
        });
      }
      return res.json({ authorized: true });
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const [emailOk, passwordOk] = await Promise.all([
      verifyControlAdminEmail(email),
      verifyControlPassword(password),
    ]);

    if (!emailOk || !passwordOk) {
      recordFailedLoginAttempt(ip);
      return res.status(401).json({
        error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
      });
    }

    clearLoginAttempts(ip);
    return res.json({ token: issueControlSessionToken() });
  });

  app.post('/api/chat', async (req, res) => {
    const ip = extractClientIp(
      req.ip,
      req.headers['x-forwarded-for'],
      req.socket.remoteAddress
    );
    const rateCheck = checkChatRateLimit(ip);
    if (!rateCheck.allowed) {
      return res.status(429).json({ error: rateCheck.error });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const modelName = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
    const { message, history = [], mode = 'explain', thinkingMode = false } = req.body ?? {};
    if (typeof message !== 'string' || !message.trim() || message.length > 2000) {
      return res.status(400).json({ error: 'يرجى كتابة سؤال كيميائي واضح قبل الإرسال.' });
    }

    const localAnswer = answerFromLocalCurriculum(message);

    if (!apiKey) {
      return res.json({
        reply: localAnswer,
        isLocalFallback: true,
      });
    }

    const systemInstruction = SYSTEM_INSTRUCTIONS[mode] ?? SYSTEM_INSTRUCTIONS.explain;
    const thinkingLevel = thinkingMode ? ThinkingLevel.HIGH : ThinkingLevel.LOW;

    const formattedHistory = Array.isArray(history)
      ? (history as IncomingMessage[])
          .filter(
            (m) =>
              m &&
              (m.role === 'user' || m.role === 'model') &&
              typeof m.text === 'string' &&
              m.text.trim()
          )
          .slice(-16)
          .map((m) => ({
            role: m.role,
            parts: [{ text: m.text.slice(0, 4000) }],
          }))
      : [];

    const groundedMessage = localAnswer
      ? `سؤال الطالب: ${message.trim()}\n\nمقتطف مرجعي من المنهج والملزمة (التزم به نصاً عند التطابق):\n${localAnswer.slice(0, 3000)}`
      : message.trim();

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const supportsThinkingLevel = /^gemini-[34]/i.test(modelName);
      const chatConfig: {
        systemInstruction: string;
        thinkingConfig?: { thinkingLevel: ThinkingLevel };
      } = {
        systemInstruction,
      };
      if (supportsThinkingLevel) {
        chatConfig.thinkingConfig = {
          thinkingLevel,
        };
      }

      const chat = ai.chats.create({
        model: modelName,
        history: formattedHistory,
        config: chatConfig,
      });

      const response = await chat.sendMessage({
        message: groundedMessage,
      });

      const reply = response.text?.trim();
      if (!reply) {
        return res.status(502).json({
          error: 'لم يرد المساعد الذكي بمحتوى نصي. حاول إعادة صياغة السؤال.',
        });
      }

      return res.json({
        reply,
        model: modelName,
        thinkingLevel: thinkingMode ? 'HIGH' : 'LOW',
      });
    } catch (error) {
      const errName = error instanceof Error ? error.name : 'UnknownError';
      console.error(`Gemini chat fallback triggered (${errName})`);
      return res.json({
        reply: localAnswer,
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
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('index.html')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (
            filePath.includes(`${path.sep}malzama-pages${path.sep}`) ||
            filePath.includes(`${path.sep}malzama-diagrams${path.sep}`)
          ) {
            res.setHeader('Cache-Control', 'public, max-age=604800');
          } else if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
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
