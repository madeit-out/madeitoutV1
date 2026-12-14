import mongomock
import pytest
from flask_jwt_extended import create_access_token

from App import socketio
from App.demo import create_demo_account


@pytest.fixture()
def seeded(app, monkeypatch):
    db = mongomock.MongoClient()["made_it_out"]
    monkeypatch.setattr(app, "db", db)
    guest = create_demo_account(db, "hash")
    trip = db.trips.find_one({"created_by": guest["_id"], "title": "Lisbon Long Weekend"})
    with app.app_context():
        token = create_access_token(identity=str(guest["_id"]))
        outsider = create_access_token(identity="0" * 24)
    return db, guest, trip, token, outsider


def _events(client, name):
    return [e["args"][0] for e in client.get_received("/chat") if e["name"] == name]


def test_rejects_connection_without_token(app):
    client = socketio.test_client(app, namespace="/chat")
    assert not client.is_connected("/chat")


def test_member_gets_history_and_can_send(app, seeded):
    db, guest, trip, token, _ = seeded
    client = socketio.test_client(app, namespace="/chat", auth={"token": token})
    assert client.is_connected("/chat")

    client.emit("joinTripRoom", str(trip["_id"]), namespace="/chat")
    history = _events(client, "historical messages")[0]
    assert [m["text"] for m in history][0] == "Landed! Grabbing a cab to Alfama now."
    assert history[0]["senderUsername"] == "Jordan"

    client.emit("chat message", {"tripId": str(trip["_id"]), "text": "  See you there  "}, namespace="/chat")
    sent = _events(client, "chat message")[0]
    assert sent["text"] == "See you there"
    assert sent["senderUsername"] == "Guest"
    assert db.trip_chats.count_documents({"tripId": trip["_id"]}) == 5


def test_non_member_cannot_join_or_send(app, seeded):
    db, _, trip, _, outsider = seeded
    client = socketio.test_client(app, namespace="/chat", auth={"token": outsider})
    client.emit("joinTripRoom", str(trip["_id"]), namespace="/chat")
    client.emit("chat message", {"tripId": str(trip["_id"]), "text": "hi"}, namespace="/chat")
    received = client.get_received("/chat")
    assert all(e["name"] == "error" for e in received)
    assert db.trip_chats.count_documents({"tripId": trip["_id"]}) == 4
