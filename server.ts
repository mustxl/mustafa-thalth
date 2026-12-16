import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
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
} from './src/server/controlAuth.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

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

  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/control/login', async (req, res) => {
    try {
      const missingEnvKeys = getMissingControlAuthEnvKeys();
      if (missingEnvKeys.length > 0) {
        return res.status(503).json({
          error: `إعدادات دخول المشرف غير مكتملة على الخادم. يرجى ضبط المتغيرات التالية: ${missingEnvKeys.join('، ')}.`,
        });
      }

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

      const token = issueControlSessionToken();
      if (!token) {
        return res.status(503).json({
          error: 'تعذر إصدار جلسة المشرف لعدم توفر مفتاح التوقيع على الخادم.',
        });
      }

      clearLoginAttempts(ip);
      return res.json({ token });
    } catch (error) {
      const errName = error instanceof Error ? error.name : 'UnknownError';
      console.error(`[server /api/control/login] Unexpected error (${errName})`);
      return res.status(500).json({
        error: 'حدث خطأ غير متوقع أثناء التحقق. يرجى المحاولة لاحقاً.',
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
