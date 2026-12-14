
from bson import ObjectId, errors
from flask import Blueprint, current_app, jsonify
from flask_jwt_extended import get_jwt_identity, jwt_required

from .. import validation as v
from ..models.event import Event
from .sockets import notify_trip

events_bp = Blueprint("events", __name__)

# Fields a trip member can set on an event, each with its validator. Anything
# else in the body (_id, created_by, trip_id on update...) is ignored.
EVENT_FIELDS = {
    "title": lambda val: v.text(val, "title", v.MAX_TITLE, allow_empty=False),
    "notes": lambda val: v.text(val, "notes", v.MAX_LONG_TEXT),
    "location": lambda val: v.text(val, "location", v.MAX_SHORT_TEXT),
    "start_time": lambda val: v.iso_datetime(val, "start_time"),
    "end_time": lambda val: v.iso_datetime(val, "end_time"),
    "type": lambda val: v.choice(val, "type", v.EVENT_TYPES),
    "cost": lambda val: v.number(val, "cost"),
    "status": lambda val: v.choice(val, "status", v.EVENT_STATUSES),
}


def clean_event_fields(data):
    return {key: clean(data[key]) for key, clean in EVENT_FIELDS.items() if key in data}


def get_user_object_id():
    identity = get_jwt_identity()
    try:
        return ObjectId(identity)
    except (errors.InvalidId, TypeError):
        return None


@events_bp.route("/", methods=["POST"])
@jwt_required()
def create_event():
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    data = v.json_body()
    if not data.get("trip_id") or not data.get("title"):
        return jsonify({"error": "Missing trip_id and title"}), 400
    if not isinstance(data["trip_id"], str):
        return jsonify({"error": "Invalid trip_id format"}), 400
    fields = clean_event_fields(data)

    try:
        trip_obj_id = ObjectId(data["trip_id"])
        trip = db.trips.find_one({"_id": trip_obj_id, "members": user_id})
        if not trip:
            return jsonify({"error": "Trip not found or you are not a member"}), 403

        event = Event.from_dict(
            {
                "start_time": None,
                "end_time": None,
                **{k: val for k, val in fields.items() if val is not None},
                "trip_id": trip_obj_id,
                "created_by": user_id,
            }
        )
        result = db.events.insert_one(event.to_dict())
        created_event = db.events.find_one({"_id": result.inserted_id})
        notify_trip(trip_obj_id, "events")
        return jsonify(Event.from_dict(created_event).to_json()), 201
    except errors.InvalidId:
        return jsonify({"error": "Invalid trip_id format"}), 400
    except ValueError as e:
        return jsonify({"error": str(e)}), 400


@events_bp.route("/<trip_id>", methods=["GET"])
@jwt_required()
def get_trip_events(trip_id):
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        trip_obj_id = ObjectId(trip_id)
        trip = db.trips.find_one({"_id": trip_obj_id, "members": user_id})
        if not trip:
            return jsonify({"error": "Trip not found or unauthorized"}), 404

        events_from_db = list(
            db.events.find({"trip_id": trip_obj_id}).sort("start_time", 1)
        )
        return jsonify([Event.from_dict(e).to_json() for e in events_from_db])
    except errors.InvalidId:
        return jsonify({"error": "Invalid trip ID"}), 400


@events_bp.route("/event/<event_id>", methods=["PUT"])
@jwt_required()
def update_event(event_id):
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        event_obj_id = ObjectId(event_id)
    except errors.InvalidId:
        return jsonify({"error": "Invalid event ID"}), 400

    event_to_update = db.events.find_one({"_id": event_obj_id})
    if not event_to_update:
        return jsonify({"error": "Event not found"}), 404

    trip = db.trips.find_one({"_id": event_to_update["trip_id"], "members": user_id})
    if not trip:
        return jsonify({"error": "You do not have permission to edit this event"}), 403

    update_fields = clean_event_fields(v.json_body())

    if not update_fields:
        return jsonify({"error": "No update fields provided"}), 400

    update = {"$set": update_fields}
    if "location" in update_fields and update_fields["location"] != event_to_update.get("location"):
        # The place changed, so its saved map pin is stale; the map looks it up again.
        update["$unset"] = {"lat": "", "lng": ""}
    db.events.update_one({"_id": event_obj_id}, update)
    updated_event = db.events.find_one({"_id": event_obj_id})
    notify_trip(trip["_id"], "events")
    return jsonify(Event.from_dict(updated_event).to_json())


@events_bp.route("/event/<event_id>", methods=["DELETE"])
@jwt_required()
def delete_event(event_id):
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        event_obj_id = ObjectId(event_id)
    except errors.InvalidId:
        return jsonify({"error": "Invalid event ID"}), 400

    event_to_delete = db.events.find_one({"_id": event_obj_id})
    if not event_to_delete:
        return jsonify({"message": "Event already deleted"}), 200

    trip = db.trips.find_one({"_id": event_to_delete["trip_id"], "members": user_id})
    if not trip:
        return (
            jsonify({"error": "You do not have permission to delete this event"}),
            403,
        )

    db.events.delete_one({"_id": event_obj_id})
    # An idea promoted into this event goes back on the shortlist.
    db.proposals.update_many(
        {"event_id": event_obj_id}, {"$set": {"status": "open"}, "$unset": {"event_id": ""}}
    )
    notify_trip(trip["_id"], "events")
    notify_trip(trip["_id"], "proposals")
    return jsonify({"message": "Event deleted successfully"})
