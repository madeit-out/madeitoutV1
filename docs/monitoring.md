# Monitoring: error tracking and uptime

The app is wired for [Sentry](https://sentry.io) error tracking and an external uptime monitor on `/api/health`. Both are off until you add their settings, so local runs, tests and CI never contact them. Never commit any of these values; they go only in Render and GitHub settings.

## What gets reported

| Where | What | Code |
| --- | --- | --- |
| Flask API | Unhandled exceptions in routes and Socket.IO handlers, `logger.warning`/`error` lines, and 10% of request traces (health checks are never traced) | [`App/Backend/App/monitoring.py`](../App/Backend/App/monitoring.py) |
| React app | Uncaught errors and promise rejections, render crashes (caught by an error boundary that shows a reload screen), and 10% of page-load traces linked to the API calls they make | [`App/frontend/src/lib/monitoring.js`](../App/frontend/src/lib/monitoring.js), [`ErrorBoundary.jsx`](../App/frontend/src/components/ErrorBoundary.jsx) |
| Deploy workflow | Marks the release (commit SHA) as deployed to production after the smoke test passes | [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) |

**Privacy.** No user info, IP addresses, cookies, request bodies, query strings, local variables, database query values or AI prompts are collected, there is no session replay, and email addresses are masked in error messages and logs before they leave the app. Tests in `test_monitoring.py` and `monitoring.test.js` check this.

**Releases.** Every event carries the commit SHA as its release: the backend reads `RENDER_GIT_COMMIT` at runtime, and the frontend build bakes it in. Frontend source maps are uploaded to Sentry during the Render build and deleted before the site is served, so stack traces point at the real source without exposing it.

**Cost.** The Sentry SDK is only downloaded by browsers when a DSN is set, so the main bundle doesn't grow.

## Set up Sentry (about 10 minutes)

1. Sign up at [sentry.io](https://sentry.io/signup/) on the free **Developer** plan.
2. Create a project: **Projects > Create Project**, platform **React**, name it `madeitout`. One project holds both frontend and backend errors (they're told apart by the `platform` tag).
3. Copy the DSN from **Settings > Projects > madeitout > Client Keys (DSN)**. A DSN only allows sending events, which is why it's safe in browser code.
4. Create an auth token for source maps and releases: **Settings > Developer Settings > Organization Tokens > Create New Token**. Copy it right away; Sentry shows it once.
5. Note your **organization slug** (in the URL: `https://<org-slug>.sentry.io`).
6. In the **Render dashboard**, open the `madeitoutV1` service > **Environment** and add:

   | Key | Value |
   | --- | --- |
   | `SENTRY_DSN` | the DSN from step 3 (backend) |
   | `VITE_SENTRY_DSN` | the same DSN (frontend, read at build time) |
   | `SENTRY_AUTH_TOKEN` | the token from step 4 (source map upload during the build) |
   | `SENTRY_ORG` | your org slug |
   | `SENTRY_PROJECT` | `madeitout` |

   Click **Save, rebuild, and deploy**.
7. In **GitHub**, open the repo > **Settings > Secrets and variables > Actions**:
   - **Secrets** tab > New repository secret: `SENTRY_AUTH_TOKEN` = the token from step 4.
   - **Variables** tab > New repository variable: `SENTRY_ORG` = your org slug, and `SENTRY_PROJECT` = `madeitout`.

   The next deploy then marks its release as deployed. Without these, that step just prints "skipping".
8. Optional: **Settings > Integrations > GitHub** in Sentry links each release to its commits and suspect commits to new issues.

### Check that it works

- Open https://madeitoutv1.onrender.com, open the browser dev tools console and run `setTimeout(() => { throw new Error("Sentry test") })`. Within a minute it shows under **Issues** with release = the deployed commit and a readable stack trace.
- New issues email you by default (**Alerts** to change that).
- Optional env vars: `SENTRY_TRACES_SAMPLE_RATE` (backend, default `0.1` in production) and `SENTRY_ENVIRONMENT` / `VITE_SENTRY_ENVIRONMENT` (default `production` on Render).

## Set up uptime monitoring with UptimeRobot (about 5 minutes)

UptimeRobot's free plan has 50 monitors at 5-minute intervals, email alerts and one public status page, and is meant for personal, non-commercial projects like this one. ([Better Stack](https://betterstack.com/uptime) has a similar free plan if you prefer it; the steps are the same.)

1. Sign up at [uptimerobot.com](https://uptimerobot.com).
2. **New monitor**: type **HTTP(s)**, friendly name `Made It Out API`, URL `https://madeitoutv1.onrender.com/api/health`, interval **5 minutes**, alert contact = your email. `/api/health` returns **503 when MongoDB is unreachable**, so a broken database counts as down, not just a crashed server.
3. Optional: **Status pages > New status page**, add the monitor, and you get a public URL to link from the README or your portfolio.
4. Optional README badge: open the monitor, then **Integrations & API > API > Monitor-specific API keys** and create one for this monitor. That key is **read-only for this one monitor**, made for public badges. Then add this to the badge row at the top of `README.md`, replacing `<KEY>`:

   ```markdown
   [![Uptime (30 days)](https://img.shields.io/uptimerobot/ratio/30/<KEY>?label=uptime%2030d)](https://stats.uptimerobot.com/<status-page-id>)
   ```

The monitor's 5-minute checks also keep Render's free instance awake, alongside the [Keep alive](../.github/workflows/keep-alive.yml) workflow.
