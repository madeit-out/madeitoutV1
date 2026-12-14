"""Group planning for a trip: activity ideas with votes, and shared expenses.

Every change is pushed to the trip's other members over Socket.IO (see
sockets.notify_trip), so open itinerary pages refresh without a reload.
"""

from datetime import datetime

from bson import ObjectId, errors
from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required

from ..group import compute_balances, settle_up, split_cents, to_cents
from ..models.event import Event
from .sockets import notify_trip

group_bp = Blueprint("group", __name__)

EVENT_TYPES = {"activity", "food", "lodging", "transport", "flight"}
EXPENSE_CATEGORIES = {"food", "lodging", "transport", "activity", "flight", "other"}
MAX_TITLE = 120
MAX_NOTES = 500


def _oid(value):
    try:
        return ObjectId(value)
    except (errors.InvalidId, TypeError):
        return None


def _member_trip(trip_id):
    """(trip, user ObjectId, error response) for the signed-in member."""
    user_id = _oid(get_jwt_identity())
    trip_obj_id = _oid(trip_id)
    if not user_id:
        return None, None, (jsonify({"error": "Unauthorized"}), 401)
    if not trip_obj_id:
        return None, None, (jsonify({"error": "Invalid trip ID"}), 400)
    trip = current_app.db.trips.find_one({"_id": trip_obj_id, "members": user_id})
    if not trip:
        return None, None, (jsonify({"error": "Trip not found or unauthorized"}), 404)
    return trip, user_id, None


def _usernames(db, ids):
    users = db.users.find({"_id": {"$in": list(ids)}}, {"username": 1})
    return {u["_id"]: u.get("username") or "Traveler" for u in users}


def _text(data, key, limit):
    value = data.get(key)
    return value.strip()[:limit] if isinstance(value, str) else ""


def _iso(value):
    return value.isoformat() + "Z" if isinstance(value, datetime) else value


# ---------------------------------------------------------------------------
# Activity ideas and votes
# ---------------------------------------------------------------------------


def _proposal_json(doc, names, me):
    up = doc.get("up", [])
    down = doc.get("down", [])
    vote = 1 if me in up else -1 if me in down else 0
    return {
        "_id": str(doc["_id"]),
        "trip_id": str(doc["trip_id"]),
        "title": doc["title"],
        "notes": doc.get("notes", ""),
        "location": doc.get("location", ""),
        "type": doc.get("type", "activity"),
        "cost": doc.get("cost"),
        "created_by": str(doc["created_by"]),
        "created_by_username": names.get(doc["created_by"], "Former member"),
        "up": [{"id": str(u), "username": names.get(u, "Former member")} for u in up],
        "down": [{"id": str(u), "username": names.get(u, "Former member")} for u in down],
        "score": len(up) - len(down),
        "my_vote": vote,
        "status": doc.get("status", "open"),
        "event_id": str(doc["event_id"]) if doc.get("event_id") else None,
        "created_at": _iso(doc.get("created_at")),
    }


def _proposals_payload(db, trip, me):
    docs = list(db.proposals.find({"trip_id": trip["_id"]}))
    people = set(trip.get("members", []))
    for d in docs:
        people.update([d["created_by"], *d.get("up", []), *d.get("down", [])])
    names = _usernames(db, people)
    items = [_proposal_json(d, names, me) for d in docs]
    # Open ideas first, most popular on top; then the ones already added.
    items.sort(key=lambda p: (p["status"] != "open", -p["score"], p["created_at"] or ""))
    return {"proposals": items, "member_count": len(trip.get("members", []))}


@group_bp.route("/<trip_id>/proposals", methods=["GET"])
@jwt_required()
def list_proposals(trip_id):
    trip, me, err = _member_trip(trip_id)
    if err:
        return err
    return jsonify(_proposals_payload(current_app.db, trip, me))


@group_bp.route("/<trip_id>/proposals", methods=["POST"])
@jwt_required()
def create_proposal(trip_id):
    trip, me, err = _member_trip(trip_id)
    if err:
        return err
    data = request.get_json(silent=True) or {}
    title = _text(data, "title", MAX_TITLE)
    if not title:
        return jsonify({"error": "Give the idea a name."}), 400
    kind = data.get("type") if data.get("type") in EVENT_TYPES else "activity"
    cost = None
    if data.get("cost") not in (None, ""):
        cents = to_cents(data.get("cost"))
        if cents is None:
            return jsonify({"error": "Cost must be a positive amount."}), 400
        cost = cents / 100
    doc = {
        "_id": ObjectId(),
        "trip_id": trip["_id"],
        "title": title,
        "notes": _text(data, "notes", MAX_NOTES),
        "location": _text(data, "location", MAX_TITLE),
        "type": kind,
        "cost": cost,
        "created_by": me,
        # Suggesting something counts as a vote for it.
        "up": [me],
        "down": [],
        "status": "open",
        "created_at": datetime.utcnow(),
    }
    db = current_app.db
    db.proposals.insert_one(doc)
    notify_trip(trip["_id"], "proposals")
    names = _usernames(db, {me})
    return jsonify(_proposal_json(doc, names, me)), 201


def _find_proposal(trip, proposal_id):
    pid = _oid(proposal_id)
    if not pid:
        return None
    return current_app.db.proposals.find_one({"_id": pid, "trip_id": trip["_id"]})


@group_bp.route("/<trip_id>/proposals/<proposal_id>/vote", methods=["POST"])
@jwt_required()
def vote_proposal(trip_id, proposal_id):
    trip, me, err = _member_trip(trip_id)
    if err:
        return err
    proposal = _find_proposal(trip, proposal_id)
    if not proposal:
        return jsonify({"error": "Idea not found"}), 404
    if proposal.get("status") != "open":
        return jsonify({"error": "Voting has closed on this idea."}), 409
    value = (request.get_json(silent=True) or {}).get("value")
    if value not in (1, -1, 0):
        return jsonify({"error": "Vote must be 1, -1 or 0."}), 400

    db = current_app.db
    db.proposals.update_one({"_id": proposal["_id"]}, {"$pull": {"up": me, "down": me}})
    if value:
        db.proposals.update_one(
            {"_id": proposal["_id"]}, {"$addToSet": {"up" if value == 1 else "down": me}}
        )
    notify_trip(trip["_id"], "proposals")
    return jsonify(_proposals_payload(db, trip, me))


@group_bp.route("/<trip_id>/proposals/<proposal_id>/promote", methods=["POST"])
@jwt_required()
def promote_proposal(trip_id, proposal_id):
    """Turn a winning idea into an itinerary event."""
    trip, me, err = _member_trip(trip_id)
    if err:
        return err
    proposal = _find_proposal(trip, proposal_id)
    if not proposal:
        return jsonify({"error": "Idea not found"}), 404
    if proposal.get("status") != "open":
        return jsonify({"error": "This idea is already on the itinerary."}), 409

    data = request.get_json(silent=True) or {}
    start, end = data.get("start_time"), data.get("end_time")
    try:
        starts = datetime.fromisoformat(str(start))
        ends = datetime.fromisoformat(str(end))
    except ValueError:
        return jsonify({"error": "Pick a start and end time."}), 400
    if ends <= starts:
        return jsonify({"error": "The end time must be after the start."}), 400

    db = current_app.db
    event = Event(
        trip_id=trip["_id"],
        title=proposal["title"],
        location=proposal.get("location", ""),
        start_time=str(start),
        end_time=str(end),
        created_by=me,
        type=proposal.get("type", "activity"),
        notes=proposal.get("notes", ""),
        participants=proposal.get("up", []),
        cost=proposal.get("cost"),
    )
    event_doc = event.to_dict()
    if proposal.get("lat") is not None and proposal.get("lng") is not None:
        # Keep a known map pin so the stop shows without a geocoder lookup.
        event_doc.update(lat=proposal["lat"], lng=proposal["lng"])
    db.events.insert_one(event_doc)
    db.proposals.update_one(
        {"_id": proposal["_id"], "status": "open"},
        {"$set": {"status": "added", "event_id": event._id}},
    )
    notify_trip(trip["_id"], "proposals")
    notify_trip(trip["_id"], "events")
    return jsonify({"event": event.to_json(), **_proposals_payload(db, trip, me)}), 201


@group_bp.route("/<trip_id>/proposals/<proposal_id>", methods=["DELETE"])
@jwt_required()
def delete_proposal(trip_id, proposal_id):
    trip, me, err = _member_trip(trip_id)
    if err:
        return err
    proposal = _find_proposal(trip, proposal_id)
    if not proposal:
        return jsonify({"message": "Idea already removed"}), 200
    if me not in (proposal["created_by"], trip["created_by"]):
        return jsonify({"error": "Only whoever suggested it or the trip owner can remove it."}), 403
    current_app.db.proposals.delete_one({"_id": proposal["_id"]})
    notify_trip(trip["_id"], "proposals")
    return jsonify({"message": "Idea removed"})


# ---------------------------------------------------------------------------
# Shared expenses
# ---------------------------------------------------------------------------


def _expense_json(doc, names):
    shares = split_cents(doc["amount_cents"], doc["split_among"])
    return {
        "_id": str(doc["_id"]),
        "kind": doc.get("kind", "expense"),
        "description": doc.get("description", ""),
        "category": doc.get("category", "other"),
        "amount_cents": doc["amount_cents"],
        "paid_by": str(doc["paid_by"]),
        "paid_by_username": names.get(doc["paid_by"], "Former member"),
        "split_among": [
            {"id": str(p), "username": names.get(p, "Former member"), "share_cents": shares[p]}
            for p in doc["split_among"]
        ],
        "date": doc.get("date"),
        "created_by": str(doc["created_by"]),
        "created_at": _iso(doc.get("created_at")),
    }


def _expenses_payload(db, trip, me):
    docs = list(db.expenses.find({"trip_id": trip["_id"]}).sort("created_at", -1))
    members = list(trip.get("members", []))
    people = set(members)
    for d in docs:
        people.update([d["paid_by"], *d["split_among"]])
    names = _usernames(db, people)

    balances = compute_balances(docs, members)
    spent = {p: 0 for p in balances}
    paid = {p: 0 for p in balances}
    for d in docs:
        if d.get("kind") == "settlement":
            continue
        paid[d["paid_by"]] = paid.get(d["paid_by"], 0) + d["amount_cents"]
        for p, share in split_cents(d["amount_cents"], d["split_among"]).items():
            spent[p] = spent.get(p, 0) + share

    def who(p):
        return {"id": str(p), "username": names.get(p, "Former member")}

    return {
        "expenses": [_expense_json(d, names) for d in docs],
        "members": [who(m) for m in members],
        "balances": [
            {**who(p), "balance_cents": b, "paid_cents": paid.get(p, 0), "share_cents": spent.get(p, 0)}
            for p, b in sorted(balances.items(), key=lambda kv: -kv[1])
        ],
        "payments": [
            {"from": who(x["from"]), "to": who(x["to"]), "amount_cents": x["amount_cents"]}
            for x in settle_up(balances)
        ],
        "total_cents": sum(d["amount_cents"] for d in docs if d.get("kind") != "settlement"),
        "my_balance_cents": balances.get(me, 0),
        "me": str(me),
    }


@group_bp.route("/<trip_id>/expenses", methods=["GET"])
@jwt_required()
def list_expenses(trip_id):
    trip, me, err = _member_trip(trip_id)
    if err:
        return err
    return jsonify(_expenses_payload(current_app.db, trip, me))


def _member_ids(trip, raw_ids):
    """Parse ids and keep only current members, in trip order, deduplicated."""
    wanted = {_oid(i) for i in raw_ids or []}
    return [m for m in trip.get("members", []) if m in wanted]


@group_bp.route("/<trip_id>/expenses", methods=["POST"])
@jwt_required()
def create_expense(trip_id):
    trip, me, err = _member_trip(trip_id)
    if err:
        return err
    data = request.get_json(silent=True) or {}
    description = _text(data, "description", MAX_TITLE)
    if not description:
        return jsonify({"error": "Say what the expense was for."}), 400
    cents = to_cents(data.get("amount"))
    if cents is None:
        return jsonify({"error": "Amount must be a positive number."}), 400

    paid_by = _member_ids(trip, [data.get("paid_by") or str(me)])
    if not paid_by:
        return jsonify({"error": "Whoever paid must be on the trip."}), 400
    split_among = (
        _member_ids(trip, data.get("split_among"))
        if data.get("split_among") is not None
        else list(trip.get("members", []))
    )
    if not split_among:
        return jsonify({"error": "Split it with at least one person on the trip."}), 400

    category = data.get("category") if data.get("category") in EXPENSE_CATEGORIES else "other"
    date = data.get("date") if isinstance(data.get("date"), str) else None
    doc = {
        "_id": ObjectId(),
        "trip_id": trip["_id"],
        "kind": "expense",
        "description": description,
        "category": category,
        "amount_cents": cents,
        "paid_by": paid_by[0],
        "split_among": split_among,
        "date": date[:10] if date else datetime.utcnow().date().isoformat(),
        "created_by": me,
        "created_at": datetime.utcnow(),
    }
    db = current_app.db
    db.expenses.insert_one(doc)
    notify_trip(trip["_id"], "expenses")
    return jsonify(_expenses_payload(db, trip, me)), 201


@group_bp.route("/<trip_id>/settle", methods=["POST"])
@jwt_required()
def record_settlement(trip_id):
    """Record that one member paid another back."""
    trip, me, err = _member_trip(trip_id)
    if err:
        return err
    data = request.get_json(silent=True) or {}
    payer = _member_ids(trip, [data.get("from")])
    payee = _member_ids(trip, [data.get("to")])
    if not payer or not payee or payer == payee:
        return jsonify({"error": "Pick two different people on the trip."}), 400
    if me not in (payer[0], payee[0]):
        return jsonify({"error": "Only the two people involved can record this payment."}), 403
    cents = to_cents(data.get("amount"))
    if cents is None:
        return jsonify({"error": "Amount must be a positive number."}), 400

    db = current_app.db
    names = _usernames(db, {payer[0], payee[0]})
    db.expenses.insert_one(
        {
            "_id": ObjectId(),
            "trip_id": trip["_id"],
            "kind": "settlement",
            "description": f"{names.get(payer[0])} paid {names.get(payee[0])}",
            "category": "other",
            "amount_cents": cents,
            "paid_by": payer[0],
            "split_among": payee,
            "date": datetime.utcnow().date().isoformat(),
            "created_by": me,
            "created_at": datetime.utcnow(),
        }
    )
    notify_trip(trip["_id"], "expenses")
    return jsonify(_expenses_payload(db, trip, me)), 201


@group_bp.route("/<trip_id>/expenses/<expense_id>", methods=["DELETE"])
@jwt_required()
def delete_expense(trip_id, expense_id):
    trip, me, err = _member_trip(trip_id)
    if err:
        return err
    db = current_app.db
    eid = _oid(expense_id)
    doc = db.expenses.find_one({"_id": eid, "trip_id": trip["_id"]}) if eid else None
    if not doc:
        return jsonify(_expenses_payload(db, trip, me))
    if me not in (doc["created_by"], doc["paid_by"], trip["created_by"]):
        return jsonify({"error": "Only whoever added or paid it, or the trip owner, can delete it."}), 403
    db.expenses.delete_one({"_id": doc["_id"]})
    notify_trip(trip["_id"], "expenses")
    return jsonify(_expenses_payload(db, trip, me))
