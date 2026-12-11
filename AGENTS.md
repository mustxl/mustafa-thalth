# AGENTS.md — Build rules for this project

Project: Arabic (RTL) study app for students, React + Vite + Firebase PWA, deployed to **Vercel** from GitHub.
Read this file completely before every task. If the user's message conflicts with it, the user's message wins. Always reply to the user in Arabic.

---

## 0. Golden rules (most important)

1. **UI freeze.** Never change visible text, layout, colors, spacing, animations, icons, or the booklet (الملزمة) viewer unless the user explicitly asks. A "fix", "cleanup", "performance" or "security" request is NOT permission to change how the app looks.
2. **If a fix would change anything visible, stop and ask first.** Describe the visual difference in one sentence and wait.
3. **Smallest possible diff.** Edit only the files the task needs. Do not rewrite, rename, move, or reformat files you were not asked to touch. Do not add dependencies without saying why.
4. **Never claim something is fixed or working without running it.** Run `npm run lint`, `npm run typecheck` (or `tsc --noEmit`), `npm test` and `npm run build`. Report the real result. If a command does not exist, say so and add it.
5. **Do not guess.** If a model name, API, config key or library version is uncertain, check the official docs or ask. Never invent identifiers.

---

## 1. Deployment parity (Vercel)

- Production = static Vite build + Vercel serverless functions in `/api`. The Express `server.ts` is only for local dev / AI Studio preview.
- **Every backend endpoint must exist as an `/api/*.ts` handler**, with the real logic in a shared module (e.g. `src/server/`) that both `server.ts` and `/api` import. Never implement an endpoint only in `server.ts` — it will silently not exist on Vercel.
- Check `vercel.json` rewrites so the SPA fallback does not swallow `/api/*`.
- Serverless is stateless: in-memory rate limiting, sessions, or caches do not work across instances. Use signed stateless tokens, or Firestore / a KV store, and say so in the code comments.
- Every new env var must be added to `.env.example` (names only, no values) and to a **"Manual steps"** section in `README.md`.

## 2. Secrets and security

- **No secrets in source, ever**: no passwords, password hashes, salts, admin emails, tokens, or API keys in `.ts`, `.json`, `firestore.rules`, or docs. Read them from environment variables. If a required secret is missing, the server must **fail closed** (refuse to start / return 503), never fall back to a hardcoded default or a random value.
- Firebase web config (`apiKey`, `authDomain`, …) is public by design and may stay in the client. Gemini / admin / signing keys must stay server-side only.
- Firestore rules: least privilege, no `allow read, write: if true`. Identify admins with custom claims or an `admins/{uid}` document, not a hardcoded email.
- Every API endpoint: validate input, cap body size and string lengths, rate-limit AI endpoints, never return stack traces.
- Google sign-in: the consent screen must show the app name (Google Cloud → Google Auth Platform → Branding, and Firebase → Public-facing name), the Vercel domain must be in Firebase **Authorized domains**, and the app must be "In production". Put these as manual steps in the README; you cannot do them from code.

## 3. AI tutor / Gemini features

- Model name comes from env `GEMINI_MODEL` with a **known valid** default. Never invent model IDs.
- **Ground answers in the app's own content.** Retrieve the relevant booklet pages/sections, pass them as context, and show the source page numbers. If nothing relevant is found, say so instead of answering from general knowledge as if it were the booklet.
- Do not tell the model to answer "verbatim from the book" unless it is quoting retrieved text.
- Cap conversation history (last ~16 messages) and message length, use timeouts / `AbortController`, and show a clear Arabic error or a clearly-labelled local fallback.
- No empty `catch`. Log the error server-side and return a safe message.

## 4. Performance and assets

- Split the bundle by route with `React.lazy` + `Suspense`. Large data (>50 KB, e.g. page lists, question banks) must be a JSON file fetched on demand, not imported into the main bundle.
- Images: prefer WebP/AVIF, correct pixel dimensions, `loading="lazy"`, `decoding="async"`; preload only the current page ±1. Cover image, favicon and PWA icons must be sized properly (a favicon should be tens of KB, not hundreds).
- **Converting the booklet page images changes how pages look.** Ask the user before doing it, keep quality high (≥ 85), and compare visually.
- Fonts: self-host or `preconnect` + `font-display: swap`; subset for Arabic.
- Avoid large `blur` / `backdrop-filter` areas and heavy animations on mobile; honor `prefers-reduced-motion`. (Again: do not remove existing effects without asking — propose it.)
- PWA: do not precache tens of MB of page images. Use runtime caching with a max entry count.

## 5. Repository hygiene

- Never leave these in the project, `public/`, or the exported ZIP: screenshots, test captures, PDFs, videos, build output (`dist/`, `dev-dist/`), tool folders (`.aistudio/`, `.claude/`), tool bundles, duplicates of the favicon, or unused uploaded files. Before deleting an asset, `grep` for references and **list the files to the user first**.
- Keep the project ZIP under **100 MB**.
- `package.json`: real project name and version, `engines.node`, scripts `dev`, `build`, `preview`, `lint`, `typecheck`, `test`. `start` must run built output, not a `.ts` file. Keep **one** lockfile (`package-lock.json`).
- `.gitignore` must cover `node_modules`, `dist`, `dev-dist`, `.env*` (except `.env.example`), `.aistudio`, `.claude`.

## 6. Arabic / RTL / mobile

- `<html lang="ar" dir="rtl">`. Use logical CSS (`margin-inline-start`, `padding-inline-end`, `inset-inline-*`), not left/right.
- Keep chemical formulas, URLs and numbers inside LTR spans (`<bdi>` or `dir="ltr"`) so they do not get reordered.
- Mobile-first: most students use phones. Touch targets ≥ 44 px, readable line-height (≥ 1.7 for Arabic body text), test at 360 px width.
- Basic accessibility: `alt` text, visible focus states, sufficient contrast, labels on icon buttons.

---

## 7. Before you finish — checklist

- [ ] The change is limited to what was asked; **no visible UI change** (or the user approved it)
- [ ] `lint`, `typecheck`, `test`, `build` were actually run and their results are reported
- [ ] No secrets or personal data were added to source, rules, or docs
- [ ] New endpoints exist under `/api` as well as in `server.ts`
- [ ] New env vars are in `.env.example` and the README "Manual steps"
- [ ] No leftover junk files, screenshots, or large unused assets

## 8. Final report format (in Arabic, short)

1. **ما الذي تغيّر:** list of files and one line each
2. **ما الذي لم يتغيّر:** explicitly confirm the interface and booklet are untouched
3. **خطوات يدوية مطلوبة منك:** Firebase / Google Cloud / Vercel settings you cannot do from code
4. **مخاطر أو أشياء لم أستطع التحقق منها:** be honest
