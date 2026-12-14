from datetime import datetime, timedelta

import mongomock
import pytest

from App.demo import DEMO_ROLE, cleanup_expired_demos, create_demo_account


@pytest.fixture()
def db():
    return mongomock.MongoClient()["made_it_out"]


def test_demo_account_is_seeded_with_trips_and_events(db):
    guest = create_demo_account(db, "hash")

    assert guest["role"] == DEMO_ROLE
    trips = list(db.trips.find({"created_by": guest["_id"]}))
    assert len(trips) == 3
    # Every trip has companions and itinerary events.
    for trip in trips:
        assert len(trip["members"]) >= 2
        assert db.events.count_documents({"trip_id": trip["_id"]}) >= 5
    # One trip is happening now, one is upcoming and one is in the past.
    today = datetime.utcnow().date().isoformat()
    assert any(t["arrival"] <= today <= t["departure"] for t in trips)
    assert any(t["arrival"] > today for t in trips)
    assert any(t["departure"] < today for t in trips)


def test_each_demo_is_private(db):
    a = create_demo_account(db, "hash")
    b = create_demo_account(db, "hash")
    assert a["email"] != b["email"]
    a_members = {m for t in db.trips.find({"created_by": a["_id"]}) for m in t["members"]}
    assert b["_id"] not in a_members


def test_cleanup_removes_only_expired_demos(db):
    old = create_demo_account(db, "hash", now=datetime.utcnow() - timedelta(days=2))
    fresh = create_demo_account(db, "hash")
    db.users.insert_one({"username": "real", "email": "real@example.com", "role": "user"})

    removed = cleanup_expired_demos(db)

    assert removed == 4  # guest + 3 companions
    assert db.users.find_one({"_id": old["_id"]}) is None
    assert db.trips.count_documents({"created_by": old["_id"]}) == 0
    assert db.users.find_one({"_id": fresh["_id"]}) is not None
    assert db.users.find_one({"email": "real@example.com"}) is not None


def test_demo_endpoint_returns_token(app, client, monkeypatch):
    monkeypatch.setattr(app, "db", mongomock.MongoClient()["made_it_out"])
    res = client.post("/api/auth/demo")
    assert res.status_code == 201
    body = res.get_json()
    assert body["access_token"]
    assert body["user"]["role"] == DEMO_ROLE
    assert "password" not in body["user"]
