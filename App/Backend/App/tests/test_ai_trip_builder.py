"""Tests for the AI trip builder. Gemini is always mocked; no network calls."""

import json
from datetime import date, datetime

import mongomock
import pytest
from flask_jwt_extended import create_access_token

from App import ai_trip_builder as builder
from App import limiter
from App.ai_trip_builder import (
    DEMO_DAILY_LIMIT,
    TripBuilderError,
    check_and_count_usage,
    normalize_draft,
    parse_model_json,
)

START = date(2027, 3, 10)

LISBON_DRAFT = {
    "title": "Lisbon in Four Days",
    "destination": "Lisbon, Portugal",
    "summary": "Trams, tiles and pastéis.",
    "budget": 900,
    "days": [
        {
            "theme": "Alfama and the old town",
            "events": [
                {"title": "Check in", "location": "Alfama", "start_time": "15:00", "end_time": "16:00", "type": "lodging", "cost": 120},
                {"title": "Tram 28", "location": "Martim Moniz", "start_time": "10:00", "end_time": "11:30", "type": "transport", "cost": 3.1},
            ],
        },
        {"theme": "Belém", "events": [{"title": "Jerónimos", "location": "Belém", "start_time": "09:30", "end_time": "11:00", "type": "activity", "cost": 12}]},
        {"theme": "Sintra", "events": [{"title": "Pena Palace", "location": "Sintra", "start_time": "10:00", "end_time": "14:00", "type": "activity", "cost": 20}]},
        {"theme": "Last bites", "events": [{"title": "Time Out Market", "location": "Cais do Sodré", "start_time": "12:00", "end_time": "13:00", "type": "food", "cost": 18}]},
    ],
}


class FakeResponse:
    def __init__(self, body, status=200):
        self._body = body
        self.status_code = status
        self.ok = status < 400

    def json(self):
        return self._body


def gemini_reply(draft):
    return FakeResponse({"candidates": [{"content": {"parts": [{"text": json.dumps(draft)}]}}]})


# ---------- normalize_draft ----------


def test_normalize_recomputes_dates_and_sorts_events():
    draft = normalize_draft(LISBON_DRAFT, START)
    assert draft["start_date"] == "2027-03-10"
    assert draft["end_date"] == "2027-03-13"
    assert [d["date"] for d in draft["days"]] == ["2027-03-10", "2027-03-11", "2027-03-12", "2027-03-13"]
    assert [e["start_time"] for e in draft["days"][0]["events"]] == ["10:00", "15:00"]


def test_normalize_repairs_bad_events():
    raw = {
        "title": "T",
        "destination": "D",
        "days": [
            {
                "events": [
                    {"title": "Backwards", "start_time": "18:00", "end_time": "17:00", "type": "spaceship", "cost": -5},
                    {"title": "No time", "start_time": "noonish"},
                    {"title": "", "start_time": "09:00"},
                    "not an event",
                ]
            }
        ],
    }
    draft = normalize_draft(raw, START)
    events = draft["days"][0]["events"]
    assert len(events) == 1
    assert events[0] == {
        "title": "Backwards",
        "location": "",
        "start_time": "18:00",
        "end_time": "19:00",
        "type": "activity",
        "cost": None,
        "notes": "",
    }


def test_normalize_caps_days_and_fills_budget_from_costs():
    raw = {"title": "Long", "destination": "Anywhere", "days": [{"events": [{"title": "x", "start_time": "09:00", "end_time": "10:00", "cost": 10}]}] * 30}
    draft = normalize_draft(raw, START)
    assert len(draft["days"]) == builder.MAX_DAYS
    assert draft["budget"] == 10 * builder.MAX_DAYS


@pytest.mark.parametrize("raw", [None, {}, {"title": "x", "destination": "y", "days": []}, {"title": "", "destination": "y", "days": [{}]}])
def test_normalize_rejects_unusable_drafts(raw):
    with pytest.raises(TripBuilderError):
        normalize_draft(raw, START)


def test_parse_model_json_accepts_code_fences():
    assert parse_model_json('```json\n{"a": 1}\n```') == {"a": 1}
    with pytest.raises(TripBuilderError):
        parse_model_json("Sorry, I can't help with that.")


def test_gemini_is_asked_for_schema_json(monkeypatch):
    captured = {}

    def fake_post(url, params, json, timeout):
        captured.update(url=url, params=params, body=json)
        return gemini_reply(LISBON_DRAFT)

    monkeypatch.setattr(builder.requests, "post", fake_post)
    draft = builder.generate_draft("4 days in Lisbon, mid budget", START, "test-key")

    assert draft["title"] == "Lisbon in Four Days"
    assert captured["params"] == {"key": "test-key"}
    config = captured["body"]["generationConfig"]
    assert config["responseMimeType"] == "application/json"
    assert config["responseJsonSchema"] == builder.TRIP_DRAFT_SCHEMA
    prompt = captured["body"]["contents"][0]["parts"][0]["text"]
    assert "4 days in Lisbon, mid budget" in prompt
    assert "2027-03-10" in prompt


def test_daily_cap_is_lower_for_demo_accounts():
    db = mongomock.MongoClient()["made_it_out"]
    guest = {"_id": "g1", "role": "demo"}
    now = datetime(2027, 3, 1, 12)
    for _ in range(DEMO_DAILY_LIMIT):
        check_and_count_usage(db, guest, now=now)
    with pytest.raises(TripBuilderError) as exc:
        check_and_count_usage(db, guest, now=now)
    assert exc.value.status == 429
    # A new day resets the count.
    check_and_count_usage(db, guest, now=datetime(2027, 3, 2, 8))


# ---------- HTTP endpoints ----------


@pytest.fixture()
def api(app, client, monkeypatch):
    db = mongomock.MongoClient()["made_it_out"]
    monkeypatch.setattr(app, "db", db)
    monkeypatch.setattr(limiter, "enabled", False)
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    user_id = db.users.insert_one({"username": "guest", "email": "g@demo", "role": "demo"}).inserted_id
    with app.app_context():
        token = create_access_token(identity=str(user_id))
    return client, db, user_id, {"Authorization": f"Bearer {token}"}


def test_draft_endpoint_returns_normalized_draft(api, monkeypatch):
    client, _, _, headers = api
    monkeypatch.setattr(builder.requests, "post", lambda *a, **k: gemini_reply(LISBON_DRAFT))

    res = client.post("/api/ai/trip-draft", json={"prompt": "4 days in Lisbon, mid budget", "start_date": "2027-03-10"}, headers=headers)

    assert res.status_code == 200
    body = res.get_json()
    assert body["draft"]["destination"] == "Lisbon, Portugal"
    assert len(body["draft"]["days"]) == 4
    assert body["remaining_today"] == DEMO_DAILY_LIMIT - 1


def test_draft_endpoint_requires_login(client):
    assert client.post("/api/ai/trip-draft", json={"prompt": "Lisbon"}).status_code == 401


def test_draft_endpoint_without_key_is_503(api, monkeypatch):
    client, _, _, headers = api
    monkeypatch.delenv("GEMINI_API_KEY")
    res = client.post("/api/ai/trip-draft", json={"prompt": "Lisbon"}, headers=headers)
    assert res.status_code == 503


def test_draft_endpoint_rejects_bad_input(api):
    client, _, _, headers = api
    assert client.post("/api/ai/trip-draft", json={}, headers=headers).status_code == 400
    assert client.post("/api/ai/trip-draft", json={"prompt": "x" * 600}, headers=headers).status_code == 400
    assert client.post("/api/ai/trip-draft", json={"prompt": "Rome", "start_date": "soon"}, headers=headers).status_code == 400


def test_draft_endpoint_reports_gemini_failure(api, monkeypatch):
    client, _, _, headers = api
    monkeypatch.setattr(builder.requests, "post", lambda *a, **k: FakeResponse({"error": {"message": "quota"}}, 429))
    res = client.post("/api/ai/trip-draft", json={"prompt": "Rome"}, headers=headers)
    assert res.status_code == 502
    assert "busy" in res.get_json()["error"]


def test_save_creates_trip_and_events(api):
    client, db, user_id, headers = api
    edited = normalize_draft(LISBON_DRAFT, START)
    edited["title"] = "My Lisbon"
    edited["days"][3]["events"] = []  # user deleted the last day's plans

    res = client.post("/api/ai/trip-draft/save", json={"draft": edited}, headers=headers)

    assert res.status_code == 201
    body = res.get_json()
    assert body["events_created"] == 4
    trip = db.trips.find_one({"title": "My Lisbon"})
    assert trip["created_by"] == user_id
    assert trip["members"] == [user_id]
    assert (trip["arrival"], trip["departure"]) == ("2027-03-10", "2027-03-13")
    assert trip["source"] == "ai"
    events = list(db.events.find({"trip_id": trip["_id"]}).sort("start_time", 1))
    assert events[0]["start_time"] == "2027-03-10T10:00:00"
    assert events[0]["type"] == "transport"
    assert body["trip"]["_id"] == str(trip["_id"])


def test_save_rejects_invalid_draft(api):
    client, db, _, headers = api
    res = client.post("/api/ai/trip-draft/save", json={"draft": {"title": "x"}}, headers=headers)
    assert res.status_code == 400
    assert db.trips.count_documents({}) == 0
