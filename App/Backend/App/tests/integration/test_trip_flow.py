"""Trips, invites and itinerary events: the core planner workflow."""

TRIP = {
    "title": "Tokyo in spring",
    "destination": "Tokyo, Japan",
    "arrival": "2031-04-01",
    "departure": "2031-04-09",
    "description": "Cherry blossoms",
    "budget": 2500,
}


def _create_trip(api, token, **overrides):
    res = api.call("POST", "/api/trips/", token=token, json={**TRIP, **overrides})
    assert res.status_code == 201, res.get_json()
    return res.get_json()["trip"]


def _event(trip, title, start="2031-04-02T09:00:00", end="2031-04-02T10:00:00", **extra):
    return {"trip_id": trip["_id"], "title": title, "start_time": start, "end_time": end,
            **extra}


def test_create_read_update_delete_trip(api, db):
    token, user = api.register("owner")
    trip = _create_trip(api, token)
    assert trip["owner_username"] == "owner"
    assert trip["members"] == [user["_id"]]

    listed = api.call("GET", "/api/trips/my-trips", token=token).get_json()
    assert [t["_id"] for t in listed] == [trip["_id"]]

    res = api.call("PUT", f"/api/trips/{trip['_id']}", token=token,
                   json={"title": "Tokyo and Kyoto"})
    assert res.status_code == 200
    assert res.get_json()["title"] == "Tokyo and Kyoto"

    res = api.call("POST", "/api/events/", token=token, json=_event(trip, "Fushimi Inari"))
    assert res.status_code == 201
    assert api.call("DELETE", f"/api/trips/{trip['_id']}", token=token).status_code == 200
    assert db.trips.count_documents({}) == 0
    assert db.events.count_documents({}) == 0  # events go with their trip


def test_trip_validation(api):
    token, _ = api.register("val")
    missing = api.call("POST", "/api/trips/", token=token, json={"title": "No dates"})
    assert missing.status_code == 400
    bad_date = api.call("POST", "/api/trips/", token=token,
                        json={**TRIP, "arrival": "next tuesday"})
    assert bad_date.status_code == 400
    assert api.call("GET", "/api/trips/not-an-id", token=token).status_code == 400


def test_invite_and_accept_makes_user_a_member(api):
    owner, _ = api.register("host")
    guest, guest_user = api.register("friend")
    trip = _create_trip(api, owner)

    res = api.call("POST", f"/api/trips/{trip['_id']}/invite", token=owner,
                   json={"email": "friend@example.com"})
    assert res.status_code == 200
    again = api.call("POST", f"/api/trips/{trip['_id']}/invite", token=owner,
                     json={"email": "friend@example.com"})
    assert again.status_code == 409

    # Before accepting, the guest cannot open the trip.
    assert api.call("GET", f"/api/trips/{trip['_id']}", token=guest).status_code == 404
    pending = api.call("GET", "/api/trips/pending-invites", token=guest).get_json()
    assert [p["trip_id"] for p in pending] == [trip["_id"]]

    accepted = api.call("POST", f"/api/trips/{trip['_id']}/accept-invite", token=guest)
    assert accepted.status_code == 200
    opened = api.call("GET", f"/api/trips/{trip['_id']}", token=guest)
    assert opened.status_code == 200
    assert guest_user["_id"] in opened.get_json()["members"]
    assert api.call("GET", "/api/trips/pending-invites", token=guest).get_json() == []


def test_only_the_owner_can_edit_or_delete(api):
    owner, _ = api.register("captain")
    member, _ = api.register("crew")
    trip = _create_trip(api, owner, memberEmails=["crew@example.com"])
    api.call("POST", f"/api/trips/{trip['_id']}/accept-invite", token=member)

    assert api.call("PUT", f"/api/trips/{trip['_id']}", token=member,
                    json={"title": "Mutiny"}).status_code == 403
    assert api.call("DELETE", f"/api/trips/{trip['_id']}", token=member).status_code == 403


def test_itinerary_events_lifecycle(api):
    owner, _ = api.register("planner")
    outsider, _ = api.register("stranger")
    trip = _create_trip(api, owner)

    later = api.call("POST", "/api/events/", token=owner, json=_event(
        trip, "Sushi dinner", "2031-04-02T19:00:00", "2031-04-02T21:00:00", location="Ginza"))
    assert later.status_code == 201
    earlier = api.call("POST", "/api/events/", token=owner, json=_event(
        trip, "Tsukiji breakfast", "2031-04-02T07:30:00", "2031-04-02T08:30:00"))
    assert earlier.status_code == 201

    events = api.call("GET", f"/api/events/{trip['_id']}", token=owner).get_json()
    assert [e["title"] for e in events] == ["Tsukiji breakfast", "Sushi dinner"]

    event_id = later.get_json()["_id"]
    updated = api.call("PUT", f"/api/events/event/{event_id}", token=owner,
                       json={"location": "Shinjuku"})
    assert updated.status_code == 200
    assert updated.get_json()["location"] == "Shinjuku"

    # People outside the trip can neither read nor add to the itinerary.
    assert api.call("GET", f"/api/events/{trip['_id']}", token=outsider).status_code == 404
    assert api.call("POST", "/api/events/", token=outsider,
                    json=_event(trip, "Gatecrash")).status_code == 403
    assert api.call("PUT", f"/api/events/event/{event_id}", token=outsider,
                    json={"title": "x"}).status_code == 403

    assert api.call("DELETE", f"/api/events/event/{event_id}", token=owner).status_code == 200
    events = api.call("GET", f"/api/events/{trip['_id']}", token=owner).get_json()
    assert [e["title"] for e in events] == ["Tsukiji breakfast"]
