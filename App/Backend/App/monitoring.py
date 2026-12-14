"""Error tracking with Sentry.

Everything here is opt-in: with no SENTRY_DSN set (local dev, tests, CI) the
SDK is never initialised and the app behaves exactly as before.

Privacy: the app handles names, emails and chat messages, so the SDK is told
not to collect user info, cookies, request bodies, query strings or local
variables, and any email address left in an error message is masked before
the event leaves the server.
"""

import logging
import os
import re

EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")

# The keep-alive workflow and uptime monitor hit these every few minutes;
# tracing them would burn the free-tier span quota on noise.
UNTRACED_PATHS = ("/api/health",)


def _release():
    """Commit SHA of the running build, so errors line up with deploys."""
    return os.getenv("SENTRY_RELEASE") or os.getenv("RENDER_GIT_COMMIT") or None


def _environment():
    if os.getenv("SENTRY_ENVIRONMENT"):
        return os.getenv("SENTRY_ENVIRONMENT")
    return "production" if os.getenv("RENDER") else "development"


def _traces_sample_rate():
    default = "0.1" if _environment() == "production" else "1.0"
    try:
        return float(os.getenv("SENTRY_TRACES_SAMPLE_RATE", default))
    except ValueError:
        return 0.0


def _mask(text):
    return EMAIL_RE.sub("[email]", text) if isinstance(text, str) else text


def scrub_event(event, _hint=None):
    """before_send hook: mask emails in messages and exception text."""
    event.pop("user", None)
    for exc in (event.get("exception") or {}).get("values") or []:
        exc["value"] = _mask(exc.get("value"))
    if "message" in event:
        event["message"] = _mask(event["message"])
    logentry = event.get("logentry")
    if isinstance(logentry, dict):
        for key in ("message", "formatted"):
            if key in logentry:
                logentry[key] = _mask(logentry[key])
        if isinstance(logentry.get("params"), (list, tuple)):
            logentry["params"] = [_mask(p) for p in logentry["params"]]
    for crumb in (event.get("breadcrumbs") or {}).get("values") or []:
        if "message" in crumb:
            crumb["message"] = _mask(crumb["message"])
    return event


def scrub_log(log, _hint=None):
    """before_send_log hook: mask emails in log lines sent to Sentry."""
    if isinstance(log, dict) and "body" in log:
        log["body"] = _mask(log["body"])
    return log


def traces_sampler(sampling_context):
    environ = sampling_context.get("wsgi_environ") or {}
    if environ.get("PATH_INFO", "") in UNTRACED_PATHS:
        return 0.0
    parent = sampling_context.get("parent_sampled")
    if parent is not None:
        return float(parent)
    return _traces_sample_rate()


def init_sentry():
    """Start Sentry if SENTRY_DSN is set. Returns True when it is running."""
    dsn = os.getenv("SENTRY_DSN", "").strip()
    if not dsn:
        return False

    import sentry_sdk
    from sentry_sdk.integrations.logging import LoggingIntegration

    sentry_sdk.init(
        dsn=dsn,
        release=_release(),
        environment=_environment(),
        traces_sampler=traces_sampler,
        # Warnings and errors only: Socket.IO logs every connection at INFO.
        integrations=[LoggingIntegration(level=logging.WARNING)],
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_bodies": [],
            "url_query_params": {"mode": "off"},
            "stack_frame_variables": False,
            "database_query_data": False,
            # Trip prompts sent to Gemini are user-written text.
            "gen_ai": {"inputs": False, "outputs": False},
        },
        before_send=scrub_event,
        before_send_log=scrub_log,
    )
    return True
