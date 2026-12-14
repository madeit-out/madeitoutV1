"""Tests for flight and hotel search. Duffel, LiteAPI and geocoding are mocked."""

from datetime import date, timedelta

import mongomock
import pytest
import requests
from flask_jwt_extended import create_access_token

from App import limiter
from App import travel_search as ts
from App.routes import travel as travel_routes
from App.travel_search import (
    TravelSearchError,
    demo_flights,
    flight_events,
    hotel_events,
    normalize_duffel_offer,
    normalize_liteapi_rates,
    parse_flight_query,
    parse_hotel_query,
)

TODAY = date(2027, 3, 1)
SOON = (date.today() + timedelta(days=30)).isoformat()
LATER = (date.today() + timedelta(days=34)).isoformat()


class FakeResponse:
    def __init__(self, body, status=200):
        self._body = body
        self.status_code = status
        self.ok = status < 400

    def json(self):
        return self._body


DUFFEL_OFFER = {
    "id": "off_0000AEdQ",
    "total_amount": "512.40",
    "total_currency": "USD",
    "owner": {"name": "Duffel Airways", "iata_code": "ZZ", "logo_symbol_url": "https://assets.duffel.com/zz.svg"},
    "slices": [
        {
            "origin": {"iata_code": "LIS", "name": "Humberto Delgado Airport", "city_name": "Lisbon"},
            "destination": {"iata_code": "JFK", "name": "John F. Kennedy International", "city_name": "New York"},
            "duration": "PT10H5M",
            "segments": [
                {"departing_at": "2027-04-02T09:15:00", "arriving_at": "2027-04-02T13:00:00",
                 "marketing_carrier": {"iata_code": "ZZ"}, "marketing_carrier_flight_number": "101"},
                {"departing_at": "2027-04-02T15:00:00", "arriving_at": "2027-04-02T19:20:00",
                 "marketing_carrier": {"iata_code": "ZZ"}, "marketing_carrier_flight_number": "202"},
            ],
        }
    ],
}

LITEAPI_BODY = {
    "data": [
        {"hotelId": "lp1", "roomTypes": [
            {"offerRetailRate": {"amount": 640.5, "currency": "USD"}, "rates": [{"name": "Deluxe King"}]},
            {"offerRetailRate": {"amount": 410, "currency": "USD"}, "rates": [{"name": "Standard Double"}]},
        ]},
        {"hotelId": "lp2", "roomTypes": [
            {"rates": [{"name": "Twin", "retailRate": {"total": [{"amount": 300, "currency": "USD"}]}}]},
        ]},
        {"hotelId": "lp3", "roomTypes": [{"rates": [{"name": "No price"}]}]},
    ],
    "hotels": [
        {"id": "lp1", "name": "Hotel Avenida", "address": "Av. da Liberdade 1", "rating": 8.74, "main_photo": "https://x/1.jpg"},
        {"id": "lp2", "name": "Alfama Rooms", "address": "Rua A 2", "rating": None},
    ],
}


# ---------- validation ----------


def test_flight_query_normalizes_input():
    q = parse_flight_query({"origin": " lis", "destination": "jfk", "departure_date": "2027-04-02",
                            "return_date": "2027-04-09", "adults": "2"}, today=TODAY)
    assert q["origin"] == "LIS" and q["destination"] == "JFK"
    assert q["return_date"] == date(2027, 4, 9)
    assert q["adults"] == 2 and q["cabin_class"] == "economy"


@pytest.mark.parametrize("args", [
    {"origin": "LISBON", "destination": "JFK", "departure_date": "2027-04-02"},
    {"origin": "LIS", "destination": "LIS", "departure_date": "2027-04-02"},
    {"origin": "LIS", "destination": "JFK", "departure_date": "2027-02-01"},
    {"origin": "LIS", "destination": "JFK", "departure_date": "2029-01-01"},
    {"origin": "LIS", "destination": "JFK", "departure_date": "2027-04-02", "return_date": "2027-04-01"},
    {"origin": "LIS", "destination": "JFK", "departure_date": "2027-04-02", "adults": "12"},
    {"origin": "LIS", "destination": "JFK", "departure_date": "2027-04-02", "cabin_class": "luxury"},
])
def test_flight_query_rejects_bad_input(args):
    with pytest.raises(TravelSearchError):
        parse_flight_query(args, today=TODAY)


def test_hotel_query_counts_nights_and_rejects_bad_ranges():
    q = parse_hotel_query({"destination": "  Lisbon,   Portugal ", "checkin": "2027-04-02", "checkout": "2027-04-05"}, today=TODAY)
    assert q["destination"] == "Lisbon, Portugal" and q["nights"] == 3 and q["adults"] == 2
    for bad in (
        {"destination": "Lisbon", "checkin": "2027-04-05", "checkout": "2027-04-05"},
        {"destination": "Lisbon", "checkin": "2027-04-01", "checkout": "2027-06-01"},
        {"destination": "", "checkin": "2027-04-01", "checkout": "2027-04-03"},
    ):
        with pytest.raises(TravelSearchError):
            parse_hotel_query(bad, today=TODAY)


# ---------- provider parsing ----------


def test_normalize_duffel_offer():
    offer = normalize_duffel_offer(DUFFEL_OFFER)
    assert offer["airline"] == "Duffel Airways"
    assert offer["price"] == {"amount": 512.4, "currency": "USD"}
    leg = offer["slices"][0]
    assert leg["origin"] == {"code": "LIS", "name": "Humberto Delgado Airport", "city": "Lisbon"}
    assert leg["departing_at"] == "2027-04-02T09:15:00"
    assert leg["arriving_at"] == "2027-04-02T19:20:00"
    assert leg["duration_minutes"] == 605
    assert leg["stops"] == 1
    assert leg["flight_numbers"] == ["ZZ101", "ZZ202"]


def test_normalize_liteapi_picks_cheapest_room_and_skips_unpriced():
    q = {"nights": 3}
    hotels = normalize_liteapi_rates(LITEAPI_BODY, q)
    assert [h["id"] for h in hotels] == ["lp2", "lp1"]
    avenida = hotels[1]
    assert avenida["name"] == "Hotel Avenida" and avenida["rating"] == 8.7
    assert avenida["price"] == {"amount": 410.0, "currency": "USD"}
    assert avenida["room"] == "Standard Double"
    assert hotels[0]["photo_url"] == ""


def test_demo_flights_are_stable_and_labelled_fictional():
    q = parse_flight_query({"origin": "LIS", "destination": "JFK", "departure_date": "2027-04-02",
                            "return_date": "2027-04-09"}, today=TODAY)
    first, again = demo_flights(q), demo_flights(q)
    assert first == again
    assert all(len(o["slices"]) == 2 for o in first)
    assert [o["price"]["amount"] for o in first] == sorted(o["price"]["amount"] for o in first)
    assert {o["airline"] for o in first} <= {name for name, _ in ts.DEMO_AIRLINES}


# ---------- turning results into events ----------


def test_flight_events_one_per_leg_with_fare_on_first():
    offer = normalize_duffel_offer(DUFFEL_OFFER)
    events = flight_events(offer, "duffel")
    assert len(events) == 1
    e = events[0]
    assert e["title"] == "Flight LIS → JFK"
    assert e["location"] == "John F. Kennedy International (JFK)"
    assert e["type"] == "flight" and e["cost"] == 512.4
    assert "ZZ101 / ZZ202" in e["notes"] and "1 stop" in e["notes"]
    assert "Demo" not in e["notes"]


def test_flight_events_reject_tampered_dates():
    offer = normalize_duffel_offer(DUFFEL_OFFER)
    offer["slices"][0]["departing_at"] = "tomorrow"
    with pytest.raises(TravelSearchError):
        flight_events(offer, "duffel")


def test_hotel_events_check_in_and_out():
    item = {"name": "Hotel Avenida", "address": "Av. da Liberdade 1", "room": "Deluxe",
            "price": {"amount": 410, "currency": "USD"}, "checkin": "2027-04-02", "checkout": "2027-04-05"}
    checkin, checkout = hotel_events(item, "demo")
    assert checkin["start_time"] == "2027-04-02T15:00:00" and checkin["cost"] == 410
    assert "3 nights" in checkin["notes"] and "Demo rate" in checkin["notes"]
    assert checkout["start_time"] == "2027-04-05T11:00:00" and checkout["cost"] is None


def test_non_usd_fare_is_not_counted_as_cost():
    offer = normalize_duffel_offer({**DUFFEL_OFFER, "total_currency": "GBP"})
    assert flight_events(offer, "duffel")[0]["cost"] is None


# ---------- endpoints ----------


@pytest.fixture()
def api(app, client, monkeypatch):
    db = mongomock.MongoClient()["made_it_out"]
    monkeypatch.setattr(app, "db", db)
    monkeypatch.setattr(limiter, "enabled", False)
    monkeypatch.delenv("DUFFEL_ACCESS_TOKEN", raising=False)
    monkeypatch.delenv("LITEAPI_API_KEY", raising=False)
    user_id = db.users.insert_one({"username": "guest", "email": "g@demo", "role": "demo"}).inserted_id
    with app.app_context():
        token = create_access_token(identity=str(user_id))
    return client, db, user_id, {"Authorization": f"Bearer {token}"}


def test_search_requires_login(client):
    assert client.get("/api/travel/flights").status_code == 401
    assert client.get("/api/travel/hotels").status_code == 401


def test_status_reports_demo_without_keys(api, monkeypatch):
    client, _, _, headers = api
    assert client.get("/api/travel/status", headers=headers).get_json() == {"flights": "demo", "hotels": "demo"}
    monkeypatch.setenv("DUFFEL_ACCESS_TOKEN", "duffel_test_x")
    assert client.get("/api/travel/status", headers=headers).get_json()["flights"] == "duffel"


def test_flight_search_falls_back_to_demo(api, monkeypatch):
    client, _, _, headers = api

    def no_network(*a, **k):
        raise AssertionError("demo mode must not call a provider")

    monkeypatch.setattr(ts.requests, "post", no_network)
    res = client.get(f"/api/travel/flights?origin=LIS&destination=JFK&departure_date={SOON}", headers=headers)
    assert res.status_code == 200
    body = res.get_json()
    assert body["source"] == "demo" and len(body["offers"]) == 6


def test_flight_search_calls_duffel_with_token(api, monkeypatch):
    client, _, _, headers = api
    monkeypatch.setenv("DUFFEL_ACCESS_TOKEN", "duffel_test_secret")
    calls = {}

    def fake_post(url, params=None, json=None, headers=None, timeout=None):
        calls.update(url=url, json=json, headers=headers, params=params)
        return FakeResponse({"data": {"offers": [DUFFEL_OFFER]}})

    monkeypatch.setattr(ts.requests, "post", fake_post)
    res = client.get(
        f"/api/travel/flights?origin=LIS&destination=JFK&departure_date={SOON}&return_date={LATER}&adults=2",
        headers=headers,
    )
    assert res.status_code == 200
    body = res.get_json()
    assert body["source"] == "duffel" and body["offers"][0]["id"] == "off_0000AEdQ"
    assert calls["url"].endswith("/air/offer_requests")
    assert calls["headers"]["Authorization"] == "Bearer duffel_test_secret"
    assert calls["headers"]["Duffel-Version"] == "v2"
    assert len(calls["json"]["data"]["slices"]) == 2
    assert len(calls["json"]["data"]["passengers"]) == 2
    assert "duffel_test_secret" not in res.get_data(as_text=True)


@pytest.mark.parametrize("failure, status", [
    (FakeResponse({"errors": []}, 500), 502),
    (FakeResponse({"errors": []}, 422), 400),
    (requests.ConnectionError("down"), 502),
])
def test_flight_search_reports_provider_failures(api, monkeypatch, failure, status):
    client, _, _, headers = api
    monkeypatch.setenv("DUFFEL_ACCESS_TOKEN", "duffel_test_secret")

    def fake_post(*a, **k):
        if isinstance(failure, Exception):
            raise failure
        return failure

    monkeypatch.setattr(ts.requests, "post", fake_post)
    res = client.get(f"/api/travel/flights?origin=LIS&destination=JFK&departure_date={SOON}", headers=headers)
    assert res.status_code == status
    assert res.get_json()["error"]


def test_flight_search_validation_error_is_400(api):
    client, _, _, headers = api
    res = client.get("/api/travel/flights?origin=Lisbon&destination=JFK&departure_date=2020-01-01", headers=headers)
    assert res.status_code == 400


def test_hotel_search_demo_and_liteapi(api, monkeypatch):
    client, _, _, headers = api
    url = f"/api/travel/hotels?destination=Lisbon,%20Portugal&checkin={SOON}&checkout={LATER}"
    demo = client.get(url, headers=headers).get_json()
    assert demo["source"] == "demo" and len(demo["hotels"]) == 6
    assert all(h["nights"] == 4 for h in demo["hotels"])

    monkeypatch.setenv("LITEAPI_API_KEY", "sand_secret")
    monkeypatch.setattr(travel_routes, "geocode", lambda db, q: (38.72, -9.14))
    seen = {}

    def fake_post(url, json=None, headers=None, timeout=None):
        seen.update(url=url, json=json, headers=headers)
        return FakeResponse(LITEAPI_BODY)

    monkeypatch.setattr(ts.requests, "post", fake_post)
    live = client.get(url, headers=headers)
    assert live.status_code == 200
    body = live.get_json()
    assert body["source"] == "liteapi" and body["hotels"][0]["name"] == "Alfama Rooms"
    assert seen["url"].endswith("/hotels/rates")
    assert seen["headers"]["X-API-Key"] == "sand_secret"
    assert seen["json"]["latitude"] == 38.72
    assert "sand_secret" not in live.get_data(as_text=True)


def test_hotel_search_unknown_city_is_404(api, monkeypatch):
    client, _, _, headers = api
    monkeypatch.setenv("LITEAPI_API_KEY", "sand_secret")
    monkeypatch.setattr(travel_routes, "geocode", lambda db, q: None)
    res = client.get(f"/api/travel/hotels?destination=Nowhereville&checkin={SOON}&checkout={LATER}", headers=headers)
    assert res.status_code == 404


def test_add_to_trip_creates_events_for_members_only(api):
    client, db, user_id, headers = api
    trip_id = db.trips.insert_one({"title": "Lisbon", "members": [user_id]}).inserted_id
    other_trip = db.trips.insert_one({"title": "Not mine", "members": []}).inserted_id
    offer = normalize_duffel_offer(DUFFEL_OFFER)

    res = client.post(f"/api/travel/trips/{trip_id}/add", json={"kind": "flight", "source": "duffel", "item": offer}, headers=headers)
    assert res.status_code == 201
    assert res.get_json()["events"][0]["type"] == "flight"
    assert db.events.count_documents({"trip_id": trip_id}) == 1

    hotel = {"name": "Hotel Avenida", "price": {"amount": 410, "currency": "USD"}, "checkin": "2027-04-02", "checkout": "2027-04-05"}
    res = client.post(f"/api/travel/trips/{trip_id}/add", json={"kind": "hotel", "item": hotel}, headers=headers)
    assert res.status_code == 201
    assert db.events.count_documents({"trip_id": trip_id}) == 3

    denied = client.post(f"/api/travel/trips/{other_trip}/add", json={"kind": "hotel", "item": hotel}, headers=headers)
    assert denied.status_code == 404
    assert client.post(f"/api/travel/trips/{trip_id}/add", json={"kind": "car"}, headers=headers).status_code == 400
    assert client.post("/api/travel/trips/nope/add", json={"kind": "hotel"}, headers=headers).status_code == 400


def test_round_trip_pins_both_legs_at_the_destination_airport():
    q = parse_flight_query({"origin": "SFO", "destination": "HND", "departure_date": "2027-04-02",
                            "return_date": "2027-04-09"}, today=TODAY)
    offer = demo_flights(q)[0]
    offer["slices"][0]["destination"]["city"] = "Tokyo"
    offer["slices"][1]["origin"]["city"] = "Tokyo"
    out, back = flight_events(offer, "demo")
    assert out["title"] == "Flight SFO → HND" and back["title"] == "Flight HND → SFO"
    assert out["location"] == back["location"] == "Tokyo (HND)"
    assert out["cost"] == offer["price"]["amount"] and back["cost"] is None
    assert "Demo fare" in out["notes"]
