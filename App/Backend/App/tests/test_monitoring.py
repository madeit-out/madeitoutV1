"""Sentry error tracking: off without a DSN, and no personal data when on."""

import sentry_sdk
from flask import Flask
from sentry_sdk.transport import Transport

from App import monitoring

# Built at runtime so the literal never appears in captured source context.
EMAIL = "ana" + "@" + "example.com"


class CapturingTransport(Transport):
    """Keeps events in memory instead of sending them to Sentry."""

    def __init__(self, options=None):
        super().__init__(options)
        self.events = []

    def capture_envelope(self, envelope):
        for item in envelope.items:
            if item.type == "event":
                self.events.append(item.payload.json)


def test_no_dsn_means_no_sentry(monkeypatch):
    monkeypatch.delenv("SENTRY_DSN", raising=False)
    called = []
    monkeypatch.setattr(sentry_sdk, "init", lambda **kw: called.append(kw))
    assert monitoring.init_sentry() is False
    assert called == []


def test_init_uses_commit_as_release_and_disables_pii(monkeypatch):
    monkeypatch.setenv("SENTRY_DSN", "https://public@o0.ingest.sentry.io/0")
    monkeypatch.setenv("RENDER", "true")
    monkeypatch.setenv("RENDER_GIT_COMMIT", "abc123")
    monkeypatch.delenv("SENTRY_RELEASE", raising=False)
    monkeypatch.delenv("SENTRY_ENVIRONMENT", raising=False)
    captured = {}
    monkeypatch.setattr(sentry_sdk, "init", lambda **kw: captured.update(kw))

    assert monitoring.init_sentry() is True
    assert captured["release"] == "abc123"
    assert captured["environment"] == "production"
    collection = captured["data_collection"]
    assert collection["user_info"] is False
    assert collection["http_bodies"] == []
    assert collection["cookies"] == {"mode": "off"}
    assert collection["stack_frame_variables"] is False


def test_scrub_event_masks_emails_and_drops_user():
    event = {
        "user": {"email": "ana@example.com", "ip_address": "1.2.3.4"},
        "message": "login failed for ana@example.com",
        "exception": {"values": [{"type": "ValueError", "value": "bad ana@example.com"}]},
        "logentry": {"message": "user %s", "params": ["ana@example.com"]},
        "breadcrumbs": {"values": [{"message": "ana@example.com joined"}]},
    }
    out = monitoring.scrub_event(event)
    assert "user" not in out
    assert "example.com" not in str(out)


def test_health_checks_are_never_traced():
    ctx = {"wsgi_environ": {"PATH_INFO": "/api/health"}, "parent_sampled": None}
    assert monitoring.traces_sampler(ctx) == 0.0


def test_flask_error_reaches_sentry_without_personal_data(monkeypatch):
    """End to end: a crashing route produces one event with nothing personal in it."""
    transport = CapturingTransport()
    monkeypatch.setenv("SENTRY_DSN", "https://public@o0.ingest.sentry.io/0")
    real_init = sentry_sdk.init
    monkeypatch.setattr(
        sentry_sdk, "init", lambda **kw: real_init(transport=transport, **kw)
    )
    try:
        assert monitoring.init_sentry() is True
        app = Flask("sentry-test")

        @app.route("/boom", methods=["POST"])
        def boom():
            raise RuntimeError(f"could not save trip for {EMAIL}")

        client = app.test_client()
        client.set_cookie("session", "secret-session-cookie")
        client.post(
            f"/boom?email={EMAIL}",
            json={"password": "hunter2", "email": EMAIL},
            headers={"Authorization": "Bearer secret-jwt"},
        )
        sentry_sdk.flush()

        assert len(transport.events) == 1
        event = transport.events[0]
        assert event["exception"]["values"][0]["type"] == "RuntimeError"
        # Drop source-code context lines: they quote this test file, not request data.
        for value in event["exception"]["values"]:
            value.pop("stacktrace", None)
        dumped = str(event)
        for leak in (EMAIL, "hunter2", "secret-jwt", "secret-session-cookie"):
            assert leak not in dumped
    finally:
        sentry_sdk.init(dsn=None)
