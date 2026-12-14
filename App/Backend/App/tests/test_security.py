"""Security hardening: headers, input validation, authorization and rate limits."""

import uuid

import pytest
from bson import ObjectId

from App import security


def _register(client, name=None):
    name = name or f"user_{uuid.uuid4().hex[:8]}"
    res = client.post(
        "/api/auth/register",
        json={"username": name, "email": f"{name}@example.com", "password": "correct-horse-1"},
    )
    assert res.status_code == 201, res.get_json()
    body = res.get_json()
    return {"Authorization": f"Bearer {body['access_token']}"}, body["user"]


def _trip(client, headers, **extra):
    res = client.post(
        "/api/trips/",
        headers=headers,
        json={
            "title": "Lisbon",
            "destination": "Lisbon, Portugal",
            "arrival": "2031-05-01",
            "departure": "2031-05-04",
            **extra,
        },
    )
    assert res.status_code == 201, res.get_json()
    return res.get_json()["trip"]


# --- Security headers -------------------------------------------------------


@pytest.mark.parametrize("path", ["/api/health", "/api/auth/me", "/"])
def test_security_headers_on_every_response(client, path):
    res = client.get(path)
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "DENY"
    assert res.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert "camera=()" in res.headers["Permissions-Policy"]
    csp = res.headers["Content-Security-Policy"]
    assert "frame-ancestors 'none'" in csp
    assert "object-src 'none'" in csp


def test_csp_allows_map_tiles_and_sockets_but_not_inline_scripts(client):
    csp = client.get("/", headers={"Host": "madeitout.example"}).headers[
        "Content-Security-Policy"
    ]
    directives = dict(d.strip().split(" ", 1) for d in csp.split(";"))
    assert directives["script-src"] == "'self'"  # no inline or eval
    assert "https:" in directives["img-src"]  # OpenStreetMap tiles, cover photos
    assert "wss://madeitout.example" in directives["connect-src"]  # Socket.IO
    assert "https://*.sentry.io" in directives["connect-src"]  # frontend error reports


def test_api_responses_are_not_cached(client):
    assert client.get("/api/health").headers["Cache-Control"] == "no-store"


def test_hsts_only_in_production(client, monkeypatch):
    assert "Strict-Transport-Security" not in client.get("/api/health").headers


def test_proxy_hops_default_off_locally_and_one_on_render(monkeypatch):
    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.delenv("RENDER_EXTERNAL_URL", raising=False)
    monkeypatch.delenv("TRUSTED_PROXY_HOPS", raising=False)
    assert security.proxy_hops() == 0
    monkeypatch.setenv("RENDER", "true")
    assert security.proxy_hops() == 1
    monkeypatch.setenv("TRUSTED_PROXY_HOPS", "2")
    assert security.proxy_hops() == 2


def test_session_cookie_is_lax_and_httponly(app):
    assert app.config["SESSION_COOKIE_SAMESITE"] == "Lax"
    assert app.config["SESSION_COOKIE_HTTPONLY"] is True


def test_oversized_body_is_rejected(client):
    res = client.post(
        "/api/auth/login",
        data="x" * (security.MAX_CONTENT_LENGTH + 1),
        content_type="application/json",
    )
    assert res.status_code == 413


# --- NoSQL injection and input validation -----------------------------------


@pytest.mark.parametrize(
    "body",
    [
        {"email": {"$ne": None}, "password": "whatever-123"},
        {"email": {"$gt": ""}, "password": {"$ne": None}},
        {"email": ["a@example.com"], "password": "whatever-123"},
    ],
)
def test_login_rejects_operator_objects(client, body):
    _register(client)
    res = client.post("/api/auth/login", json=body)
    assert res.status_code == 400
    assert "access_token" not in (res.get_json() or {})


def test_login_with_non_object_body_is_a_400(client):
    assert client.post("/api/auth/login", json=["x"]).status_code == 400


@pytest.mark.parametrize(
    "body",
    [
        {"username": {"$ne": None}, "email": "a@example.com", "password": "correct-horse-1"},
        {"username": "ok_name", "email": "not-an-email", "password": "correct-horse-1"},
        {"username": "ok_name", "email": "b@example.com", "password": "x" * 500},
        {"username": "<script>", "email": "c@example.com", "password": "correct-horse-1"},
    ],
)
def test_register_validates_fields(client, body):
    assert client.post("/api/auth/register", json=body).status_code == 400


def test_google_only_account_cannot_password_login(client, app):
    app.db.users.insert_one({"username": "g", "email": "google-only@example.com", "password": None})
    res = client.post(
        "/api/auth/login", json={"email": "google-only@example.com", "password": "anything-1"}
    )
    assert res.status_code == 401


def test_login_still_accepts_password_typed_with_spaces(client):
    name = f"user_{uuid.uuid4().hex[:8]}"
    client.post(
        "/api/auth/register",
        json={"username": name, "email": f"{name}@example.com", "password": "pass phrase 9 "},
    )
    res = client.post(
        "/api/auth/login", json={"email": f"{name}@example.com", "password": "pass phrase 9 "}
    )
    assert res.status_code == 200


@pytest.mark.parametrize("bad_url", ["javascript:alert(1)", "data:text/html,hi", "//evil"])
def test_profile_picture_must_be_http_url(client, bad_url):
    headers, _ = _register(client)
    res = client.put("/api/auth/me", headers=headers, json={"profile_picture_url": bad_url})
    assert res.status_code == 400


def test_profile_update_ignores_role_and_email(client, app):
    headers, user = _register(client)
    res = client.put(
        "/api/auth/me",
        headers=headers,
        json={"bio": "Hi", "role": "admin", "email": "takeover@example.com"},
    )
    assert res.status_code == 200
    doc = app.db.users.find_one({"_id": ObjectId(user["_id"])})
    assert doc["role"] == "user"
    assert doc["email"] != "takeover@example.com"


def test_trip_fields_are_validated(client):
    headers, _ = _register(client)
    trip = _trip(client, headers)
    for body in (
        {"cover_image_url": "javascript:alert(1)"},
        {"arrival": {"$gt": ""}},
        {"budget": "lots"},
        {"title": "x" * 1000},
    ):
        res = client.put(f"/api/trips/{trip['_id']}", headers=headers, json=body)
        assert res.status_code == 400, body


def test_event_create_ignores_server_owned_fields(client, app):
    headers, user = _register(client)
    trip = _trip(client, headers)
    forged_id = ObjectId()
    res = client.post(
        "/api/events/",
        headers=headers,
        json={
            "trip_id": trip["_id"],
            "title": "Tram 28",
            "start_time": "2031-05-01T10:00",
            "_id": str(forged_id),
            "created_by": str(ObjectId()),
            "participants": [str(ObjectId())],
        },
    )
    assert res.status_code == 201, res.get_json()
    event = res.get_json()
    assert event["_id"] != str(forged_id)
    assert event["created_by"] == user["_id"]
    assert event["participants"] == []


def test_event_type_must_be_known(client):
    headers, _ = _register(client)
    trip = _trip(client, headers)
    res = client.post(
        "/api/events/",
        headers=headers,
        json={"trip_id": trip["_id"], "title": "x", "type": {"$ne": 1}},
    )
    assert res.status_code == 400


def test_invite_by_email_rejects_operator_object(client):
    headers, _ = _register(client)
    trip = _trip(client, headers)
    res = client.post(
        f"/api/trips/{trip['_id']}/invite", headers=headers, json={"email": {"$ne": None}}
    )
    assert res.status_code == 400


# --- Authorization ----------------------------------------------------------


def test_people_named_at_creation_are_invited_not_added(client, app):
    owner, _ = _register(client)
    friend_headers, friend = _register(client)
    trip = _trip(client, owner, memberEmails=[friend["email"]])
    assert friend["_id"] not in trip["members"]

    # The friend can't open it until they accept.
    assert client.get(f"/api/trips/{trip['_id']}", headers=friend_headers).status_code == 404
    res = client.post(f"/api/trips/{trip['_id']}/accept-invite", headers=friend_headers)
    assert res.status_code == 200
    assert client.get(f"/api/trips/{trip['_id']}", headers=friend_headers).status_code == 200
    doc = app.db.trips.find_one({"_id": ObjectId(trip["_id"])})
    assert ObjectId(friend["_id"]) not in doc.get("pending_invitations", [])


def test_outsiders_cannot_read_or_change_a_trip(client):
    owner, _ = _register(client)
    outsider, _ = _register(client)
    trip = _trip(client, owner)
    tid = trip["_id"]
    event = client.post(
        "/api/events/", headers=owner, json={"trip_id": tid, "title": "Dinner"}
    ).get_json()

    assert client.get(f"/api/trips/{tid}", headers=outsider).status_code == 404
    assert client.get(f"/api/trips/{tid}/map", headers=outsider).status_code == 404
    assert client.get(f"/api/events/{tid}", headers=outsider).status_code == 404
    assert client.put(f"/api/trips/{tid}", headers=outsider, json={"title": "x"}).status_code == 403
    assert client.delete(f"/api/trips/{tid}", headers=outsider).status_code == 403
    assert client.post(
        "/api/events/", headers=outsider, json={"trip_id": tid, "title": "x"}
    ).status_code == 403
    assert client.put(
        f"/api/events/event/{event['_id']}", headers=outsider, json={"title": "x"}
    ).status_code == 403
    assert client.delete(f"/api/events/event/{event['_id']}", headers=outsider).status_code == 403
    assert client.post(
        f"/api/trips/{tid}/invite", headers=outsider, json={"email": "a@example.com"}
    ).status_code == 404


def test_members_cannot_edit_or_delete_someone_elses_trip(client):
    owner, _ = _register(client)
    member_headers, member = _register(client)
    trip = _trip(client, owner, memberEmails=[member["email"]])
    client.post(f"/api/trips/{trip['_id']}/accept-invite", headers=member_headers)
    res = client.put(f"/api/trips/{trip['_id']}", headers=member_headers, json={"title": "Mine"})
    assert res.status_code == 403
    assert client.delete(f"/api/trips/{trip['_id']}", headers=member_headers).status_code == 403


def test_api_requires_a_token(client):
    for method, path in [
        ("GET", "/api/trips/my-trips"),
        ("POST", "/api/trips/"),
        ("GET", f"/api/events/{ObjectId()}"),
        ("POST", "/api/ai/trip-draft"),
    ]:
        assert client.open(path, method=method).status_code == 401, path


def test_google_callback_requires_matching_state(client):
    res = client.get("/api/auth/google_login/callback?code=abc&state=forged")
    assert res.status_code == 400


# --- Rate limiting ----------------------------------------------------------


def test_login_is_rate_limited(client):
    body = {"email": "nobody@example.com", "password": "wrong-password"}
    statuses = [client.post("/api/auth/login", json=body).status_code for _ in range(11)]
    assert statuses[:10] == [401] * 10
    assert statuses[10] == 429


def test_register_is_rate_limited(client):
    statuses = [
        client.post("/api/auth/register", json={"username": "x"}).status_code for _ in range(11)
    ]
    assert statuses[-1] == 429


def test_invites_are_rate_limited(client):
    headers, _ = _register(client)
    trip = _trip(client, headers)
    statuses = [
        client.post(
            f"/api/trips/{trip['_id']}/invite", headers=headers, json={"email": "x@example.com"}
        ).status_code
        for _ in range(21)
    ]
    assert statuses[-1] == 429
