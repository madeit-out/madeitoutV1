// Error tracking with Sentry, loaded only when VITE_SENTRY_DSN is set at
// build time. Without it (local dev, tests, CI) nothing is downloaded and
// every function here is a no-op.
//
// Privacy: no session replay, no default PII (IP, cookies, user), and email
// addresses are masked in anything sent.

const DSN = import.meta.env.VITE_SENTRY_DSN;
const RELEASE = import.meta.env.VITE_SENTRY_RELEASE || undefined;
const ENVIRONMENT =
  import.meta.env.VITE_SENTRY_ENVIRONMENT || (import.meta.env.PROD ? "production" : "development");

const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]+/g;

export const maskEmails = (text) =>
  typeof text === "string" ? text.replace(EMAIL_RE, "[email]") : text;

export function scrubEvent(event) {
  delete event.user;
  for (const value of event.exception?.values ?? []) {
    value.value = maskEmails(value.value);
  }
  if (event.message) event.message = maskEmails(event.message);
  for (const crumb of event.breadcrumbs ?? []) {
    crumb.message = maskEmails(crumb.message);
  }
  return event;
}

export function scrubBreadcrumb(crumb) {
  if (crumb.message) crumb.message = maskEmails(crumb.message);
  return crumb;
}

let sentry = null;
// Errors that happen while the SDK is still downloading are held here and
// sent once it is ready, so a crash on first paint is not lost.
const early = [];
const holdEarly = (e) => early.push(e.reason ?? e.error ?? e);

export function initMonitoring() {
  if (!DSN || sentry) return sentry;
  window.addEventListener("error", holdEarly);
  window.addEventListener("unhandledrejection", holdEarly);

  sentry = import("@sentry/react").then((Sentry) => {
    Sentry.init({
      dsn: DSN,
      release: RELEASE,
      environment: ENVIRONMENT,
      sendDefaultPii: false,
      integrations: [Sentry.browserTracingIntegration()],
      tracesSampleRate: ENVIRONMENT === "production" ? 0.1 : 1.0,
      // Same-origin API calls carry the trace header so frontend and
      // backend spans join up in one trace.
      tracePropagationTargets: [/^\/api/, window.location.origin],
      beforeSend: scrubEvent,
      beforeBreadcrumb: scrubBreadcrumb,
    });
    window.removeEventListener("error", holdEarly);
    window.removeEventListener("unhandledrejection", holdEarly);
    for (const err of early.splice(0)) Sentry.captureException(err);
    return Sentry;
  });
  return sentry;
}

export function reportError(error, extra) {
  if (!sentry) return;
  sentry.then((Sentry) => Sentry.captureException(error, extra));
}
