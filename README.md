# ORION — Forex Session Clock, AI Coach & Admin Panel

Complete full-stack setup on **Netlify** (Static Frontend + Netlify Functions Serverless Backend + Netlify Blobs Storage).

## Project Files

- `index.html` — Main ORION Forex Session Clock, Trading Journal, P&L Calendar, Risk Calculator, Profile & Backend-connected AI Coach.
- `admin.html` — Complete Admin Panel (Login, Overview & Logs, AI Key/Model Control, Global Announcements & Maintenance Mode, Synced Users & Trade Stats).
- `netlify.toml` — Netlify build, functions, redirects (`/admin`, `/api/*`), and security headers.
- `package.json` — `@netlify/blobs` dependency for serverless persistence.
- `netlify/functions/`:
  - `_store.mjs` — Shared Netlify Blobs storage, HMAC token auth, CORS helpers.
  - `public-config.mjs` — Public app config (announcements, maintenance, AI status — never exposes API keys).
  - `ai-chat.mjs` — Secure AI proxy (Gemini, Groq, OpenRouter, OpenAI) with server-side API key & usage logging.
  - `sync-user.mjs` — Syncs trader profile & journal summary stats.
  - `admin-auth.mjs` — Admin password verification & signed token issuance.
  - `admin-data.mjs` — Protected Admin CRUD API.

## Netlify Deployment Steps

1. Push `projects/orion-forex-app/` to GitHub (or deploy via Netlify CLI / Drag & Drop with `netlify.toml` + `package.json` + `netlify/functions/`).
2. In **Netlify Dashboard → Site Settings → Environment Variables**, set:
   - `ADMIN_PASSWORD` = your strong admin password (default fallback is `orion-admin-2026` if unset)
   - (Optional) `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` (you can also set/change the API key directly inside `admin.html`!).
3. Open `https://your-site.netlify.app/` for the app and `https://your-site.netlify.app/admin` for the Admin Panel.
