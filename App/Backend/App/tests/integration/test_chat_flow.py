"""Real-time trip chat over Socket.IO, persisted in MongoDB."""

from App import socketio


def _connect(app, token):
    client = socketio.test_client(app, namespace="/chat", auth={"token": token})
    assert client.is_connected("/chat")
    return client


def _events(client, name):
    return [e["args"][0] for e in client.get_received("/chat") if e["name"] == name]


def _trip_with_two_members(api):
    alice, _ = api.register("alice")
    bob, _ = api.register("bob")
    trip = api.call("POST", "/api/trips/", token=alice, json={
        "title": "Road trip", "destination": "Big Sur",
        "arrival": "2031-06-01", "departure": "2031-06-05",
        "memberEmails": ["bob@example.com"]}).get_json()["trip"]
    api.call("POST", f"/api/trips/{trip['_id']}/accept-invite", token=bob)
    return alice, bob, trip


def test_messages_reach_every_member_and_are_saved(app, api, db):
    alice_token, bob_token, trip = _trip_with_two_members(api)
    alice = _connect(app, alice_token)
    bob = _connect(app, bob_token)
    for c in (alice, bob):
        c.emit("joinTripRoom", trip["_id"], namespace="/chat")
        assert _events(c, "historical messages") == [[]]

    alice.emit("chat message", {"tripId": trip["_id"], "text": "Snacks on me"},
               namespace="/chat")

    received = _events(bob, "chat message")
    assert [m["text"] for m in received] == ["Snacks on me"]
    assert received[0]["senderUsername"] == "alice"
    assert db.trip_chats.count_documents({}) == 1

    # A member who joins later gets the saved history.
    late = _connect(app, bob_token)
    late.emit("joinTripRoom", trip["_id"], namespace="/chat")
    history = _events(late, "historical messages")[0]
    assert [m["text"] for m in history] == ["Snacks on me"]
    for c in (alice, bob, late):
        c.disconnect(namespace="/chat")


def test_outsiders_cannot_read_or_post(app, api, db):
    _, _, trip = _trip_with_two_members(api)
    eve_token, _ = api.register("eve")
    eve = _connect(app, eve_token)
    eve.emit("joinTripRoom", trip["_id"], namespace="/chat")
    eve.emit("chat message", {"tripId": trip["_id"], "text": "hi"}, namespace="/chat")
    received = eve.get_received("/chat")
    assert received and all(e["name"] == "error" for e in received)
    assert db.trip_chats.count_documents({}) == 0
    eve.disconnect(namespace="/chat")


def test_demo_guest_sees_seeded_chat(app, api):
    token = api.call("POST", "/api/auth/demo").get_json()["access_token"]
    trips = api.call("GET", "/api/trips/my-trips", token=token).get_json()
    lisbon = next(t for t in trips if t["title"] == "Lisbon Long Weekend")
    client = _connect(app, token)
    client.emit("joinTripRoom", lisbon["_id"], namespace="/chat")
    history = _events(client, "historical messages")[0]
    assert len(history) == 4
    client.disconnect(namespace="/chat")
