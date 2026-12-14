"""Group planning against a real MongoDB: votes and expenses end to end."""


def _lisbon(api, token):
    trips = api.call("GET", "/api/trips/my-trips", token=token).get_json()
    return next(t for t in trips if t["title"] == "Lisbon Long Weekend")


def test_vote_promote_and_settle_up(api):
    token = api.call("POST", "/api/auth/demo").get_json()["access_token"]
    trip = _lisbon(api, token)
    base = f"/api/trips/{trip['_id']}"

    ideas = api.call("GET", f"{base}/proposals", token=token).get_json()["proposals"]
    beach = next(p for p in ideas if p["title"] == "Beach afternoon in Cascais")
    res = api.call("POST", f"{base}/proposals/{beach['_id']}/vote", token=token, json={"value": 1})
    beach = next(p for p in res.get_json()["proposals"] if p["_id"] == beach["_id"])
    assert beach["score"] == 1 and beach["my_vote"] == 1

    day = trip["arrival"]
    res = api.call("POST", f"{base}/proposals/{beach['_id']}/promote", token=token,
                   json={"start_time": f"{day}T15:00", "end_time": f"{day}T18:00"})
    assert res.status_code == 201
    events = api.call("GET", f"/api/events/{trip['_id']}", token=token).get_json()
    assert any(e["title"] == "Beach afternoon in Cascais" for e in events)

    expenses = api.call("GET", f"{base}/expenses", token=token).get_json()
    assert sum(b["balance_cents"] for b in expenses["balances"]) == 0
    assert expenses["my_balance_cents"] > 0
