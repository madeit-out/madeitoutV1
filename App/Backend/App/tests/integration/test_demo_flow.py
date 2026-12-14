"""The one-click guest demo, end to end through the API."""

from datetime import datetime, timedelta

from App.demo import DEMO_ROLE, create_demo_account


def test_guest_demo_sees_seeded_trips_and_itinerary(api):
    res = api.call("POST", "/api/auth/demo")
    assert res.status_code == 201
    token = res.get_json()["access_token"]
    assert res.get_json()["user"]["role"] == DEMO_ROLE

    trips = api.call("GET", "/api/trips/my-trips", token=token).get_json()
    assert len(trips) == 3
    assert all(len(t["members_info"]) >= 2 for t in trips)

    stats = api.call("GET", "/api/trips/dashboard-stats", token=token).get_json()
    assert stats["total_trips"] == 3
    assert stats["upcoming_trips"] >= 1
    assert stats["past_trips"] >= 1

    events = api.call("GET", f"/api/events/{trips[0]['_id']}", token=token).get_json()
    assert len(events) >= 5


def test_two_guests_never_see_each_others_trips(api):
    a = api.call("POST", "/api/auth/demo").get_json()["access_token"]
    b = api.call("POST", "/api/auth/demo").get_json()["access_token"]
    a_trip = api.call("GET", "/api/trips/my-trips", token=a).get_json()[0]
    res = api.call("GET", f"/api/trips/{a_trip['_id']}", token=b)
    assert res.status_code == 404


def test_starting_a_demo_cleans_up_expired_guests(api, db):
    stale = create_demo_account(db, "hash", now=datetime.utcnow() - timedelta(days=2))
    api.call("POST", "/api/auth/demo")
    assert db.users.find_one({"_id": stale["_id"]}) is None
    assert db.trips.count_documents({"created_by": stale["_id"]}) == 0


def test_demo_login_is_rate_limited(api):
    codes = [api.call("POST", "/api/auth/demo").status_code for _ in range(6)]
    assert codes[:5] == [201] * 5
    assert codes[5] == 429
