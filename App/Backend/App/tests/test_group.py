"""Group planning: activity ideas with votes, and shared expenses."""

from datetime import datetime, timedelta

import mongomock
import pytest
from bson import ObjectId
from flask_jwt_extended import create_access_token

from App import socketio
from App.demo import cleanup_expired_demos, create_demo_account
from App.group import compute_balances, settle_up, split_cents, to_cents

# --- pure maths -------------------------------------------------------------


@pytest.mark.parametrize(
    "raw, cents",
    [("12.50", 1250), (12.5, 1250), ("$1,200", 120000), ("0.004", None), ("19.99", 1999), ("0", None),
     ("-3", None), ("abc", None), (None, None), (True, None), ("1e12", None)],
)
def test_to_cents(raw, cents):
    assert to_cents(raw) == cents


def test_split_cents_spreads_leftover_cents_and_sums_exactly():
    shares = split_cents(1000, ["a", "b", "c"])
    assert shares == {"a": 334, "b": 333, "c": 333}
    assert sum(shares.values()) == 1000
    assert split_cents(500, []) == {}


def test_balances_and_settle_up():
    expenses = [
        {"paid_by": "a", "amount_cents": 9000, "split_among": ["a", "b", "c"]},
        {"paid_by": "b", "amount_cents": 3000, "split_among": ["a", "b", "c"]},
    ]
    balances = compute_balances(expenses, ["a", "b", "c"])
    assert balances == {"a": 5000, "b": -1000, "c": -4000}
    assert sum(balances.values()) == 0

    payments = settle_up(balances)
    assert payments == [
        {"from": "c", "to": "a", "amount_cents": 4000},
        {"from": "b", "to": "a", "amount_cents": 1000},
    ]
    # Recording the suggested payments as settlements clears every balance.
    settled = expenses + [
        {"paid_by": p["from"], "amount_cents": p["amount_cents"], "split_among": [p["to"]]}
        for p in payments
    ]
    assert set(compute_balances(settled, ["a", "b", "c"]).values()) == {0}


def test_settle_up_needs_at_most_n_minus_one_payments():
    balances = {"a": 700, "b": 300, "c": -250, "d": -250, "e": -500}
    payments = settle_up(balances)
    assert len(payments) <= 4
    net = dict.fromkeys(balances, 0)
    for p in payments:
        net[p["from"]] += p["amount_cents"]
        net[p["to"]] -= p["amount_cents"]
    assert all(balances[k] + net[k] == 0 for k in balances)


# --- API --------------------------------------------------------------------


@pytest.fixture()
def demo(app, monkeypatch):
    db = mongomock.MongoClient()["made_it_out"]
    monkeypatch.setattr(app, "db", db)
    guest = create_demo_account(db, "hash")
    trips = {t["title"]: t for t in db.trips.find({"created_by": guest["_id"]})}
    users = {u["username"]: u for u in db.users.find()}
    with app.app_context():
        tokens = {
            name: {"Authorization": f"Bearer {create_access_token(identity=str(u['_id']))}"}
            for name, u in users.items()
        }
        tokens["outsider"] = {"Authorization": f"Bearer {create_access_token(identity='0' * 24)}"}
    return db, guest, trips, users, tokens


def _url(trip, rest):
    return f"/api/trips/{trip['_id']}/{rest}"


def test_demo_trip_has_ranked_ideas(client, demo):
    _, _, trips, _, tokens = demo
    res = client.get(_url(trips["Lisbon Long Weekend"], "proposals"), headers=tokens["Guest"])
    assert res.status_code == 200
    body = res.get_json()
    assert body["member_count"] == 3
    titles = [p["title"] for p in body["proposals"]]
    assert titles[0] == "Sunset at Miradouro da Senhora do Monte"  # most votes, still open
    assert titles[-1] == "Fado night in Mouraria"  # already on the itinerary
    fado = body["proposals"][-1]
    assert fado["status"] == "added" and fado["event_id"]


def test_outsiders_cannot_see_or_change_group_plans(client, demo):
    _, _, trips, _, tokens = demo
    trip = trips["Lisbon Long Weekend"]
    for method, rest in [("get", "proposals"), ("post", "proposals"), ("get", "expenses"),
                         ("post", "expenses"), ("post", "settle")]:
        res = getattr(client, method)(_url(trip, rest), json={}, headers=tokens["outsider"])
        assert res.status_code == 404, rest
    assert client.get(_url(trip, "proposals")).status_code == 401


def test_propose_vote_and_promote(client, demo):
    db, _, trips, _, tokens = demo
    trip = trips["Tokyo Spring Break"]

    res = client.post(_url(trip, "proposals"), json={"title": "  Owl café  ", "cost": "15",
                                                    "location": "Harajuku"}, headers=tokens["Jordan"])
    assert res.status_code == 201
    idea = res.get_json()
    assert idea["title"] == "Owl café" and idea["score"] == 1 and idea["my_vote"] == 1

    vote = _url(trip, f"proposals/{idea['_id']}/vote")
    assert client.post(vote, json={"value": 1}, headers=tokens["Priya"]).status_code == 200
    res = client.post(vote, json={"value": -1}, headers=tokens["Marcus"])
    mine = next(p for p in res.get_json()["proposals"] if p["_id"] == idea["_id"])
    assert mine["score"] == 1 and mine["my_vote"] == -1
    # Changing your mind replaces your vote instead of adding another.
    res = client.post(vote, json={"value": 1}, headers=tokens["Marcus"])
    mine = next(p for p in res.get_json()["proposals"] if p["_id"] == idea["_id"])
    assert mine["score"] == 3 and mine["down"] == []
    assert client.post(vote, json={"value": 5}, headers=tokens["Marcus"]).status_code == 400

    promote = _url(trip, f"proposals/{idea['_id']}/promote")
    day = trip["arrival"]
    bad = client.post(promote, json={"start_time": f"{day}T12:00", "end_time": f"{day}T11:00"},
                      headers=tokens["Guest"])
    assert bad.status_code == 400
    res = client.post(promote, json={"start_time": f"{day}T14:00", "end_time": f"{day}T15:30"},
                      headers=tokens["Guest"])
    assert res.status_code == 201
    event = res.get_json()["event"]
    assert event["title"] == "Owl café" and event["cost"] == 15
    assert len(event["participants"]) == 3  # everyone who voted for it
    assert db.events.count_documents({"trip_id": trip["_id"], "title": "Owl café"}) == 1
    # Once added, the idea is closed to votes and can't be added twice.
    assert client.post(vote, json={"value": -1}, headers=tokens["Priya"]).status_code == 409
    assert client.post(promote, json={"start_time": f"{day}T14:00", "end_time": f"{day}T15:30"},
                       headers=tokens["Guest"]).status_code == 409

    # Deleting the event puts the idea back on the shortlist.
    client.delete(f"/api/events/event/{event['_id']}", headers=tokens["Guest"])
    assert db.proposals.find_one({"title": "Owl café"})["status"] == "open"


def test_promoted_demo_idea_keeps_its_map_pin(client, demo):
    db, _, trips, _, tokens = demo
    trip = trips["Lisbon Long Weekend"]
    idea = db.proposals.find_one({"trip_id": trip["_id"], "title": "Lunch at Time Out Market"})
    day = trip["arrival"]
    res = client.post(_url(trip, f"proposals/{idea['_id']}/promote"),
                      json={"start_time": f"{day}T12:30", "end_time": f"{day}T13:30"},
                      headers=tokens["Guest"])
    event = db.events.find_one({"_id": ObjectId(res.get_json()["event"]["_id"])})
    assert (event["lat"], event["lng"]) == (idea["lat"], idea["lng"])


def test_only_author_or_owner_can_remove_an_idea(client, demo):
    db, _, trips, _, tokens = demo
    trip = trips["Lisbon Long Weekend"]
    idea = db.proposals.find_one({"trip_id": trip["_id"], "title": "Beach afternoon in Cascais"})
    url = _url(trip, f"proposals/{idea['_id']}")
    assert client.delete(url, headers=tokens["Priya"]).status_code == 403
    assert client.delete(url, headers=tokens["Guest"]).status_code == 200  # trip owner
    assert db.proposals.find_one({"_id": idea["_id"]}) is None


def test_demo_expenses_and_balances(client, demo):
    _, _, trips, _, tokens = demo
    body = client.get(_url(trips["Lisbon Long Weekend"], "expenses"), headers=tokens["Guest"]).get_json()
    assert body["total_cents"] == 69310
    assert sum(b["balance_cents"] for b in body["balances"]) == 0
    assert body["my_balance_cents"] > 0  # the guest fronted the guesthouse
    assert all(p["to"]["username"] == "Guest" for p in body["payments"])
    assert {e["kind"] for e in body["expenses"]} == {"expense", "settlement"}

    mexico = client.get(_url(trips["Mexico City Food Tour"], "expenses"), headers=tokens["Guest"]).get_json()
    assert mexico["payments"] == []  # all settled up
    assert {b["balance_cents"] for b in mexico["balances"]} == {0}


def test_add_expense_then_settle_up(client, demo):
    _, _, trips, users, tokens = demo
    trip = trips["Tokyo Spring Break"]
    jordan, priya = str(users["Jordan"]["_id"]), str(users["Priya"]["_id"])

    res = client.post(_url(trip, "expenses"),
                      json={"description": "Ramen", "amount": "30", "category": "food",
                            "paid_by": jordan, "split_among": [jordan, priya]},
                      headers=tokens["Jordan"])
    assert res.status_code == 201
    body = res.get_json()
    ramen = body["expenses"][0]
    assert ramen["amount_cents"] == 3000 and len(ramen["split_among"]) == 2
    assert sum(b["balance_cents"] for b in body["balances"]) == 0

    errors = [
        ({"description": "", "amount": 5}, "Say what"),
        ({"description": "x", "amount": "-5"}, "positive"),
        ({"description": "x", "amount": 5, "paid_by": "0" * 24}, "on the trip"),
        ({"description": "x", "amount": 5, "split_among": []}, "at least one"),
    ]
    for payload, message in errors:
        res = client.post(_url(trip, "expenses"), json=payload, headers=tokens["Jordan"])
        assert res.status_code == 400 and message in res.get_json()["error"]

    # Pay off every suggested transfer; everyone ends square.
    for p in body["payments"]:
        payer = next(n for n, u in users.items() if str(u["_id"]) == p["from"]["id"])
        res = client.post(_url(trip, "settle"),
                          json={"from": p["from"]["id"], "to": p["to"]["id"],
                                "amount": p["amount_cents"] / 100},
                          headers=tokens[payer])
        assert res.status_code == 201
    final = res.get_json()
    assert final["payments"] == []
    assert {b["balance_cents"] for b in final["balances"]} == {0}


def test_settlement_must_involve_you(client, demo):
    _, _, trips, users, tokens = demo
    trip = trips["Tokyo Spring Break"]
    res = client.post(_url(trip, "settle"),
                      json={"from": str(users["Jordan"]["_id"]), "to": str(users["Priya"]["_id"]),
                            "amount": 10},
                      headers=tokens["Marcus"])
    assert res.status_code == 403


def test_delete_expense_permissions(client, demo):
    db, _, trips, _, tokens = demo
    trip = trips["Lisbon Long Weekend"]
    exp = db.expenses.find_one({"trip_id": trip["_id"], "description": "Sintra train tickets"})
    url = _url(trip, f"expenses/{exp['_id']}")
    assert client.delete(url, headers=tokens["Jordan"]).status_code == 403
    res = client.delete(url, headers=tokens["Priya"])  # she paid it
    assert res.status_code == 200
    assert all(e["description"] != "Sintra train tickets" for e in res.get_json()["expenses"])


def test_changes_are_pushed_to_watchers(app, client, demo):
    _, _, trips, _, tokens = demo
    trip = trips["Lisbon Long Weekend"]
    token = tokens["Priya"]["Authorization"].split()[1]
    watcher = socketio.test_client(app, namespace="/chat", auth={"token": token})
    watcher.emit("watchTrip", str(trip["_id"]), namespace="/chat")

    client.post(_url(trip, "expenses"), json={"description": "Coffee", "amount": 6},
                headers=tokens["Guest"])
    client.post(_url(trip, "proposals"), json={"title": "Aquarium"}, headers=tokens["Jordan"])
    pings = [e["args"][0] for e in watcher.get_received("/chat") if e["name"] == "trip updated"]
    assert {"tripId": str(trip["_id"]), "kind": "expenses"} in pings
    assert {"tripId": str(trip["_id"]), "kind": "proposals"} in pings
    watcher.disconnect(namespace="/chat")


def test_outsider_cannot_watch_a_trip(app, demo):
    _, _, trips, _, tokens = demo
    token = tokens["outsider"]["Authorization"].split()[1]
    watcher = socketio.test_client(app, namespace="/chat", auth={"token": token})
    watcher.emit("watchTrip", str(trips["Lisbon Long Weekend"]["_id"]), namespace="/chat")
    assert [e["name"] for e in watcher.get_received("/chat")] == ["error"]


def test_cleanup_and_trip_delete_remove_group_data(client, demo):
    db, guest, trips, _, tokens = demo
    trip = trips["Tokyo Spring Break"]
    client.delete(f"/api/trips/{trip['_id']}", headers=tokens["Guest"])
    assert db.proposals.count_documents({"trip_id": trip["_id"]}) == 0
    assert db.expenses.count_documents({"trip_id": trip["_id"]}) == 0

    cleanup_expired_demos(db, now=datetime.utcnow() + timedelta(days=2))
    assert db.proposals.count_documents({}) == 0
    assert db.expenses.count_documents({}) == 0
