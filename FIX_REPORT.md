# CodeArchitect fix report (2026-12-08)

Status key: **Fixed** (changed and verified locally), **Fixed – not live-tested** (changed, needs real credentials to confirm), **Not tested** (needs your accounts), **Regression OK**.

## Issues, root causes, status

| # | Issue | Root cause | Status |
|---|---|---|---|
| 1 / 16 | AI Assistant – Gemini 404 | Default model `gemini-2.5-flash` was retired by Google on 2026-12-01. An HTTP 404 was treated as a hard error, so the configured fallback models were never tried. | Fixed – not live-tested. Defaults are now `gemini-flash-latest` → `gemini-flash-lite-latest`, `gemini-2.5-flash-lite`. A 404 moves on to the next model. If every model returns 404, the backend asks the API for available Flash models and uses one. |
| 2 | First generation fails, regeneration works | The planning call was capped at 4096 output tokens. Gemini "thinking" tokens count against that cap, so the first call ended in `MAX_TOKENS`, and the limit dialog then raised the cap for the retry. A 60 s read timeout also cut off large batches. | Fixed – not live-tested. Caps raised to 32k (planning, batches, repair) and the read timeout to 240 s. Frontend AI timeouts raised to match. |
| 3 | Organize Workspace errors | The first-run "Set Up Your Workspace" dialog had been redesigned without its CSS, so it rendered as raw elements. It also forced Gemini, GitHub and Vercel tokens all at once, with no skip, and saved the name only to the browser. | Fixed. New `DashboardOnboarding.css`. Only the name is required; tokens are optional; added "Skip for now"; the name is saved to the profile API. |
| 4 | Global Search dead | The top-bar input had no handler. | Fixed. Searches projects, file paths (new `/api/v1/search`), templates and pages, within the caller's permissions. Cmd/Ctrl+K and arrow keys work. |
| 5 | Help chat lost on reload | Messages were kept only in React state. | Fixed. New tables `help_conversations` and `help_messages`. Conversations are per user, with history, switch, delete and new. |
| 6 | Change Password visibility icons | – | Regression OK (one shared Show toggle, unchanged). |
| 7 | Login/Register visibility icons | – | Regression OK (one eye icon per form, no duplicates). |
| 8 | Generated project missing AuthContext | Nothing told the model to create it, and nothing checked that imported files exist. | Fixed – not live-tested. When the description implies accounts, an auth contract is added to the prompts and these files become required: `context/AuthContext.jsx`, `services/api.js`, `services/authService.js`, `components/ProtectedRoute.jsx`, `pages/Login.jsx`, `pages/Register.jsx`. Apps without accounts get none of them. |
| 9 | Generated frontend build failures | The model imports files it never generates and packages it never declares. | Fixed – not live-tested. After generation, unresolved relative imports are generated in up to 2 repair rounds. Undeclared packages are added to `package.json`, and `dev`/`build`/`preview` scripts are ensured. The server does not run `npm run build` (see limits). |
| 10 | Inconsistent auth APIs | No shared contract between the generated frontend and backend. | Fixed – not live-tested. One contract: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` and `POST /api/auth/logout`; Bearer token stored under the `token` key; errors as `{message}`. |
| 11 | 6 npm vulnerabilities in generated frontend | All react-router 6.x releases have high-severity advisories; old Vite/esbuild versions add moderate ones. | Fixed. Generated `package.json` files are pinned to `react-router-dom ^7.18.7`, `axios ^1.22.0`, `vite ^8.4.1` and `@vitejs/plugin-react ^6.3.1`; `npm audit` reports 0. CodeArchitect's own frontend: react-router-dom upgraded, `npm audit` reports 0. |
| 12 | Maven Wrapper missing from ZIP | Generated backends never contained it. | Fixed. Every Spring Boot `pom.xml` gets `mvnw`, `mvnw.cmd`, `.mvn/wrapper/maven-wrapper.properties` and a Render-ready `Dockerfile`. This happens at generation time, in ZIP downloads of older projects, and in GitHub pushes. `mvnw` is executable in the ZIP (mode 755) and in the GitHub push (mode 100755). |
| 13 | GitHub push | – | Not tested (needs your GitHub token). Code changed only to add wrapper files and set the executable mode. |
| 14 | Vercel deployment | – | Not tested (needs your Vercel token). Deploys are now recorded in deployment history. |
| 15 / 18 | Notifications, collaborators, team | Notifications reached only the acting user. Invites required a verified email. | Fixed. The owner is notified of collaborator actions. Invitees are notified on share, role change and removal; the owner is notified when someone leaves. Permission review found no holes. There is no organisation-level "team" entity: team access is per-project collaborators. |
| 16 (Preview) | Blank preview | The preview iframe runs at `about:srcdoc` with an opaque origin. `BrowserRouter` matched no route (blank page, no error), `localStorage` threw (breaking every AuthContext), and missing imports were silently replaced with empty modules. | Fixed. The iframe uses memory routers and in-memory storage, takes package versions from `package.json`, loads package CSS, and lists missing files on screen. Verified: rendering, sign-in state and route navigation work. |
| 17 | Email verification | Existing code forced verification for new accounts. | Fixed. `EMAIL_VERIFICATION_REQUIRED` defaults to `false`: register goes straight to login with the email filled in. |
| 19 | Shared Projects page | – | Fixed. New page with "Shared with me" and "Shared by me" tabs, owner, access level, members, Manage access and Leave. |
| 20 | Use Template page | – | Fixed. Six built-ins are seeded, and users can save their own templates; the files are copied, so later edits never change the template. Search, category and source filters, preview drawer with file viewer. "Use Template" creates an independent project. "Save as template" button on the project page. |
| 21 | Deployment history (Vercel + Render) | – | Fixed – not live-tested. New table `deployment_records`, unique on (platform, deploymentId), so a deployment is never stored twice. Filters, provider sync, details, logs, links. |
| 22 | Backend Integration page | – | Fixed – not live-tested. Render API key, link a project to a Render service, status/URL, deploy, deploy history, logs, environment variables (values masked; add, update, delete). |
| 23 | Render + Vercel hosting | Hard-coded localhost CORS, fixed port, and a mail health check that marked the app DOWN without SMTP. | Fixed. CORS comes from `FRONTEND_URL` + `CORS_ALLOWED_ORIGINS` (patterns allowed). `server.port=${PORT}`. `Backend/Dockerfile`, `render.yaml`, `Frontend/vercel.json` (SPA rewrite). `/actuator/health` is public and ignores mail. |

## Database changes (all additive; Hibernate `ddl-auto=update` creates them; no data is changed)
New tables: `help_conversations`, `help_messages`, `project_templates`, `template_files`, `deployment_records`.
New columns: `user_credentials.render_api_key`, and `projects.render_service_id`, `render_service_name`, `render_service_url`, `render_owner_id`.

## New / changed environment variables (backend)
| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_MODEL` | `gemini-flash-latest` | **Update your `.env`** if it still says `gemini-2.5-flash` (retired). |
| `GEMINI_FALLBACK_MODELS` | `gemini-flash-lite-latest,gemini-2.5-flash-lite` | Tried in order after a 404 or another retryable failure. |
| `EMAIL_VERIFICATION_REQUIRED` | `false` | Set to `true` to turn verification back on. |
| `CORS_ALLOWED_ORIGINS` | empty | Your Vercel domain(s), e.g. `https://your-app.vercel.app,https://*.vercel.app`. |
| `PORT` | 1234 | Set by Render. |
| `SHOW_SQL` | `false` | SQL logging (was always on). |
| `MAIL_HEALTH_ENABLED` | `false` | Include SMTP in `/actuator/health`. |
The Render API key is saved per user from the UI (Settings or Backend Integration). It is encrypted and is not an environment variable.

## Render / Vercel setup
- **Render (backend):** New → Blueprint from this repo (`render.yaml`, Docker runtime, `rootDir: Backend`). Set `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `JWT_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`, `GEMINI_API_KEY`, `FRONTEND_URL`, `BACKEND_URL` and `CORS_ALLOWED_ORIGINS` in the dashboard. Render has no managed MySQL, so point `DB_URL` at an external MySQL.
- **Vercel (frontend):** root directory `Frontend`, framework Vite, env `VITE_API_BASE_URL=https://<render-service>.onrender.com/api`. `vercel.json` makes deep links work on reload.

## Testing report (local: Spring Boot in Docker + MySQL 8.4 + Vite)
API suite with two users: **38/38 passed**. Covered: register without verification, login, wrong password, create/config/first generation/regeneration, ZIP with Maven Wrapper and executable `mvnw`, sharing, Shared with me / by me, share notification, viewer blocked from delete/create/generate but allowed to download, file search incl. shared projects, help chat saved and private to its user, templates list/save/use/privacy, deployment list, Render-not-connected error, workspace assistant.
Browser checks: sign-up → login, password icons, setup dialog, live preview (render + state + navigation), Use Template, Shared Projects, Deployment History, Backend Integration, Help chat survives reload, global search, Change Password. No new console errors.
Builds: backend compiles (Java 21, Spring Boot 4.1.3); frontend `vite build` passes; frontend `npm audit` 0.
Generation fixer check: missing imports detected, versions pinned, missing deps added, wrapper + Dockerfile added.

**Not tested (need your credentials):** live Gemini (the local run used mock mode), GitHub repository creation and push, Vercel deployment, Render API calls, live deployment-history sync. The existing backend unit tests were not run; one test constructor call was updated for the new parameter.

## Known limits
- The server does not run `npm install && npm run build` on generated projects (Render's Java image has no Node). The static checks above cover missing files, undeclared packages and versions.
- Render: a failed deploy has no error text in the API (the history points to the build logs). Service logs cover Render's default window. Creating a Render service is done in the Render dashboard; this app links to an existing one.
- Vercel history sync works only for the project owner (it uses the owner's token).
- Retrying a help message through the AI-limit dialog can store that user message twice.
- The six built-in templates are defined both in `StartOptions.jsx` and in `TemplateService`.
