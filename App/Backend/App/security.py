"""HTTP hardening: proxy awareness, cookie settings, body size and security headers.

Kept in one place so create_app() stays readable and the policy is easy to
review. The Content Security Policy is written for what the frontend really
loads: the bundled app from this origin, OpenStreetMap tiles and image URLs
from users or providers (trip covers, profile pictures, hotel photos, airline
logos, all under img-src https:), the Socket.IO connection back to this
origin, and Sentry's ingest host for frontend error reports.

Adding a new third-party script, browser-side API call, iframe or font host?
Add it to content_security_policy() or the browser will block it.
"""

import os

from flask import request
from werkzeug.middleware.proxy_fix import ProxyFix

# Largest JSON body any endpoint needs (an AI draft with a few dozen events is
# well under this). Bigger bodies are rejected with 413 before parsing.
MAX_CONTENT_LENGTH = 1 * 1024 * 1024

HSTS_MAX_AGE = 60 * 60 * 24 * 365


def is_production():
    return bool(os.getenv("RENDER_EXTERNAL_URL") or os.getenv("RENDER"))


def proxy_hops():
    """How many reverse proxies sit in front of the app.

    Render terminates TLS and forwards with X-Forwarded-For/-Proto, so trust
    one hop there. Elsewhere trust none, so a client can't spoof its IP (and
    dodge rate limits) by sending its own X-Forwarded-For header.
    """
    default = "1" if is_production() else "0"
    try:
        return max(0, int(os.getenv("TRUSTED_PROXY_HOPS", default)))
    except ValueError:
        return 0


def content_security_policy(host):
    # Socket.IO connects back to this origin; older Safari doesn't treat
    # ws(s):// as covered by 'self', so name it explicitly.
    sockets = f"wss://{host} ws://{host}" if host else ""
    directives = {
        "default-src": "'self'",
        "script-src": "'self'",
        # Tailwind ships a stylesheet, but React and Leaflet set inline
        # style attributes, which 'unsafe-inline' for styles allows.
        "style-src": "'self' 'unsafe-inline'",
        # Map tiles from tile.openstreetmap.org and user-supplied image URLs.
        "img-src": "'self' data: blob: https:",
        "font-src": "'self' data:",
        # Sentry's browser SDK posts errors to its ingest host (only when
        # VITE_SENTRY_DSN is set; see monitoring docs).
        "connect-src": f"'self' {sockets} https://*.sentry.io".replace("  ", " "),
        "object-src": "'none'",
        "base-uri": "'self'",
        "form-action": "'self'",
        "frame-ancestors": "'none'",
    }
    return "; ".join(f"{name} {value}" for name, value in directives.items())


def init_security(app):
    hops = proxy_hops()
    if hops:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=hops, x_proto=hops, x_host=hops)

    production = is_production()
    app.config["MAX_CONTENT_LENGTH"] = MAX_CONTENT_LENGTH
    # The app authenticates with bearer JWTs; the Flask session cookie is only
    # used for the Google OAuth "state" round trip, a top-level redirect, so
    # SameSite=Lax is enough and blocks cross-site use of the cookie.
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SECURE"] = production

    @app.after_request
    def add_security_headers(response):
        headers = response.headers
        headers.setdefault("X-Content-Type-Options", "nosniff")
        headers.setdefault("X-Frame-Options", "DENY")
        headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()"
        )
        headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        headers.setdefault("Content-Security-Policy", content_security_policy(request.host))
        if production or request.is_secure:
            headers.setdefault(
                "Strict-Transport-Security", f"max-age={HSTS_MAX_AGE}; includeSubDomains"
            )
        if request.path.startswith("/api/"):
            # API answers carry personal data; never let a shared cache keep them.
            headers.setdefault("Cache-Control", "no-store")
        return response

    return app
