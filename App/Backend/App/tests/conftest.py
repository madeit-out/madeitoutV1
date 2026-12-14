import os
import sys

import mongomock
import pytest

# === Make sure 'App' can be imported ===
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, "..", ".."))
# BACKEND_ROOT now points to: .../App/Backend

if BACKEND_ROOT not in sys.path:
    sys.path.insert(0, BACKEND_ROOT)

os.environ.setdefault("JWT_SECRET_KEY", "test-only-jwt-secret-key-0123456789")

from App import create_app, limiter  # noqa: E402


@pytest.fixture(scope="session")
def app():
    """
    Create a Flask app configured for testing.

    Unit tests run against an in-memory mongomock database, so they need no
    MongoDB server. Integration tests (tests/integration) swap in a real one.
    """
    # Your factory returns (app, socketio)
    app, socketio = create_app()
    app.config["TESTING"] = True
    app.db = mongomock.MongoClient()["made_it_out"]
    return app


@pytest.fixture(autouse=True)
def _reset_rate_limits(request):
    """Give every test that uses the app a fresh rate-limit budget, so test
    order never matters. Pure unit tests never create the app, so skip them."""
    if "app" in request.fixturenames:
        request.getfixturevalue("app")
        limiter.reset()
    yield


@pytest.fixture()
def client(app):
    """
    Flask test client for making HTTP requests.
    """
    return app.test_client()
