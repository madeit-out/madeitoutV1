"""Sign-up, sign-in and profile flows against a real MongoDB."""


def test_register_login_and_fetch_profile(api, db):
    _, user = api.register("ava", email="Ava@Example.com")
    assert user["email"] == "ava@example.com"  # emails are normalised
    assert "password" not in user

    stored = db.users.find_one({"email": "ava@example.com"})
    assert stored["password"] != "correct-horse-battery"  # only the bcrypt hash is kept

    res = api.call("POST", "/api/auth/login",
                   json={"email": "AVA@example.com", "password": "correct-horse-battery"})
    assert res.status_code == 200
    token = res.get_json()["access_token"]

    me = api.call("GET", "/api/auth/me", token=token)
    assert me.status_code == 200
    assert me.get_json()["username"] == "ava"


def test_duplicate_email_is_rejected(api):
    api.register("ben")
    res = api.call("POST", "/api/auth/register",
                   json={"username": "ben2", "email": "ben@example.com",
                         "password": "another-long-password"})
    assert res.status_code == 409


def test_wrong_password_is_rejected(api):
    api.register("cleo")
    res = api.call("POST", "/api/auth/login",
                   json={"email": "cleo@example.com", "password": "not-the-password"})
    assert res.status_code == 401


def test_protected_routes_require_a_token(api):
    assert api.call("GET", "/api/auth/me").status_code == 401
    assert api.call("GET", "/api/trips/my-trips").status_code == 401
    bad = api.call("GET", "/api/trips/my-trips", token="not-a-jwt")
    assert bad.status_code in (401, 422)


def test_profile_update_rejects_taken_username(api):
    token, _ = api.register("dana")
    api.register("eli")
    res = api.call("PUT", "/api/auth/me", token=token, json={"username": "eli"})
    assert res.status_code == 409
    ok = api.call("PUT", "/api/auth/me", token=token, json={"bio": "Window seat person"})
    assert ok.status_code == 200
    assert ok.get_json()["user"]["bio"] == "Window seat person"
