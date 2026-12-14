from datetime import datetime

import mongomock
import pytest
import requests
from bson import ObjectId
from flask_jwt_extended import create_access_token

from App import geocode
from App.demo import create_demo_account
from App.routes import trips as trips_routes


class FakeResponse:
    def __init__(self, payload, status=200):
        self.payload = payload
        self.status_code = status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}")

    def json(self):
        return self.payload


@pytest.fixture()
def db(app, monkeypatch):
    database = mongomock.MongoClient()["made_it_out"]
    monkeypatch.setattr(app, "db", database)
    monkeypatch.setattr(geocode, "MIN_INTERVAL", 0)
    return database


@pytest.fixture()
def nominatim(monkeypatch):
    """Fake Nominatim: answers from a dict of query -> (lat, lng) and records calls."""
    places = {}
    calls = []

    def fake_get(url, params=None, headers=None, timeout=None):
        calls.append(params["q"])
        assert "MadeItOut" in headers["User-Agent"]
        point = places.get(params["q"])
        return FakeResponse([{"lat": str(point[0]), "lon": str(point[1])}] if point else [])

    monkeypatch.setattr(geocode.requests, "get", fake_get)
    return places, calls


def auth(app, user_id):
    with app.app_context():
        token = create_access_token(identity=str(user_id))
    return {"Authorization": f"Bearer {token}"}


def make_trip(db, user_id, destination="Lisbon, Portugal", events=()):
    trip_id = ObjectId()
    db.trips.insert_one(
        {"_id": trip_id, "title": "T", "destination": destination, "members": [user_id], "created_by": user_id}
    )
    for i, location in enumerate(events):
        db.events.insert_one(
            {
                "_id": ObjectId(),
                "trip_id": trip_id,
                "title": f"Stop {i}",
                "location": location,
                "start_time": datetime(2026, 5, 1, 9 + i).isoformat(),
                "end_time": datetime(2026, 5, 1, 10 + i).isoformat(),
                "created_by": user_id,
                "type": "activity",
            }
        )
    return trip_id


def test_place_query_scopes_to_destination():
    assert geocode.place_query("Chiado", "Lisbon, Portugal") == "Chiado, Lisbon, Portugal"
    assert geocode.place_query("Old town, Lisbon", "Lisbon") == "Old town, Lisbon"
    assert geocode.place_query("  ", "Lisbon") == ""


def test_geocode_caches_hits_and_misses(db, nominatim):
    places, calls = nominatim
    places["Alfama"] = (38.71, -9.13)

    assert geocode.geocode(db, "Alfama") == (38.71, -9.13)
    assert geocode.geocode(db, "  alfama ") == (38.71, -9.13)
    assert geocode.geocode(db, "Nowhere") is None
    assert geocode.geocode(db, "nowhere") is None
    assert calls == ["Alfama", "Nowhere"]


def test_geocode_failure_is_not_cached(db, monkeypatch):
    def boom(*a, **k):
        raise requests.ConnectionError("down")

    monkeypatch.setattr(geocode.requests, "get", boom)
    with pytest.raises(geocode.GeocodeUnavailable):
        geocode.geocode(db, "Alfama")
    assert db.geocode_cache.count_documents({}) == 0


def test_map_returns_stops_in_order_and_saves_pins(app, client, db, nominatim):
    places, calls = nominatim
    places.update(
        {
            "Lisbon, Portugal": (38.72, -9.14),
            "Alfama, Lisbon, Portugal": (38.71, -9.13),
            "Belém, Lisbon, Portugal": (38.69, -9.21),
        }
    )
    user = ObjectId()
    trip_id = make_trip(db, user, events=["Alfama", "Belém", "Atlantis", ""])

    res = client.get(f"/api/trips/{trip_id}/map", headers=auth(app, user))

    assert res.status_code == 200
    body = res.get_json()
    assert body["center"] == {"lat": 38.72, "lng": -9.14}
    assert [s["location"] for s in body["stops"]] == ["Alfama", "Belém"]
    assert body["stops"][0]["lat"] == 38.71
    assert [u["location"] for u in body["unplaced"]] == ["Atlantis"]
    assert body["pending"] == 0
    # Pins are saved on the event, so the next load makes no lookups.
    calls.clear()
    client.get(f"/api/trips/{trip_id}/map", headers=auth(app, user))
    assert calls == []


def test_map_spreads_lookups_across_requests(app, client, db, nominatim, monkeypatch):
    places, _ = nominatim
    monkeypatch.setattr(trips_routes, "MAP_LOOKUPS_PER_REQUEST", 2)
    user = ObjectId()
    locations = ["A", "B", "C", "D"]
    places.update({f"{x}, Lisbon, Portugal": (1.0, 2.0) for x in locations})
    trip_id = make_trip(db, user, events=locations)

    first = client.get(f"/api/trips/{trip_id}/map", headers=auth(app, user)).get_json()
    # Destination (not found) + one event use the budget of 2.
    assert len(first["stops"]) == 1 and first["pending"] == 3
    second = client.get(f"/api/trips/{trip_id}/map", headers=auth(app, user)).get_json()
    assert len(second["stops"]) == 3 and second["pending"] == 1


def test_map_reports_unavailable_geocoder(app, client, db, monkeypatch):
    def boom(*a, **k):
        raise requests.Timeout("slow")

    monkeypatch.setattr(geocode.requests, "get", boom)
    user = ObjectId()
    trip_id = make_trip(db, user, events=["Alfama"])
    body = client.get(f"/api/trips/{trip_id}/map", headers=auth(app, user)).get_json()
    assert body["unavailable"] is True
    assert body["pending"] == 1
    assert body["stops"] == []


def test_map_requires_membership(app, client, db):
    trip_id = make_trip(db, ObjectId())
    res = client.get(f"/api/trips/{trip_id}/map", headers=auth(app, ObjectId()))
    assert res.status_code == 404


def test_changing_location_or_destination_clears_pins(app, client, db, nominatim):
    user = ObjectId()
    trip_id = make_trip(db, user, events=["Alfama"])
    db.trips.update_one({"_id": trip_id}, {"$set": {"lat": 1, "lng": 2}})
    db.events.update_many({}, {"$set": {"lat": 1, "lng": 2}})
    event = db.events.find_one({})

    client.put(f"/api/events/event/{event['_id']}", json={"location": "Chiado"}, headers=auth(app, user))
    assert "lat" not in db.events.find_one({"_id": event["_id"]})

    db.events.update_many({}, {"$set": {"lat": 1, "lng": 2}})
    client.put(f"/api/trips/{trip_id}", json={"destination": "Porto, Portugal"}, headers=auth(app, user))
    assert "lat" not in db.trips.find_one({"_id": trip_id})
    assert "lat" not in db.events.find_one({"_id": event["_id"]})


def test_demo_trips_map_without_any_lookups(app, client, db, nominatim):
    _, calls = nominatim
    guest = create_demo_account(db, "hash")
    for trip in db.trips.find({"created_by": guest["_id"]}):
        body = client.get(f"/api/trips/{trip['_id']}/map", headers=auth(app, guest["_id"])).get_json()
        assert body["center"]
        assert len(body["stops"]) == db.events.count_documents({"trip_id": trip["_id"]})
        assert body["unplaced"] == [] and body["pending"] == 0
    assert calls == []
