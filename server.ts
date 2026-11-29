import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { answerFromLocalCurriculum } from './src/utils/studyProgress.ts';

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
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/chat', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const { message, history = [], mode = 'explain', thinkingMode = false } = req.body ?? {};
    if (typeof message !== 'string' || !message.trim()) {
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
