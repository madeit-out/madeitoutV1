from datetime import datetime

from bson import ObjectId, errors
from flask import Blueprint, current_app, jsonify
from flask_jwt_extended import get_jwt_identity, jwt_required

from .. import geocode, limiter
from .. import validation as v
from ..models.trip import Trip

trips_bp = Blueprint("trips", __name__)


def get_user_object_id():
    """Helper to get current user's ObjectId from JWT identity."""
    identity = get_jwt_identity()
    try:
        return ObjectId(identity)
    except (errors.InvalidId, TypeError):
        return None


def _invite_emails(value):
    """memberEmails from the create-trip form: a list of email strings."""
    if value is None:
        return []
    if not isinstance(value, list):
        raise v.ValidationError("'memberEmails' must be a list of email addresses")
    if len(value) > v.MAX_INVITES:
        raise v.ValidationError(f"You can invite at most {v.MAX_INVITES} people at once")
    return [v.email(item, "memberEmails") for item in value if item]


# Fields a trip owner can change, each with its validator.
TRIP_FIELDS = {
    "title": lambda val: v.text(val, "title", v.MAX_TITLE, allow_empty=False),
    "destination": lambda val: v.text(val, "destination", v.MAX_SHORT_TEXT, allow_empty=False),
    "arrival": lambda val: v.iso_datetime(val, "arrival"),
    "departure": lambda val: v.iso_datetime(val, "departure"),
    "description": lambda val: v.text(val, "description", v.MAX_LONG_TEXT),
    "budget": lambda val: v.number(val, "budget"),
    "is_public": lambda val: v.boolean(val, "is_public"),
    "cover_image_url": lambda val: v.url(val, "cover_image_url"),
}


def enhance_trip_data(db, trip_doc):
    """
    Enhances trip data for frontend display, converting ObjectIds to strings
    and adding detailed member and owner information.
    Accepts a raw trip dictionary from MongoDB.
    """
    trip = Trip.from_dict(trip_doc)

    enhanced_data = trip.to_dict()

    member_ids = enhanced_data.get("members", [])
    members_info = []
    for member_id in member_ids:
        try:
            member_obj_id = ObjectId(member_id)
            user = db.users.find_one(
                {"_id": member_obj_id}, {"username": 1, "email": 1, "_id": 1}
            )
            if user:
                members_info.append(
                    {
                        "id": str(user["_id"]),
                        "username": user.get("username"),
                        "email": user.get("email"),
                    }
                )
        except errors.InvalidId:
            continue
    enhanced_data["members_info"] = members_info

    owner_id = enhanced_data.get("created_by")
    owner_username = "Unknown"
    if owner_id:
        try:
            owner_user = db.users.find_one({"_id": ObjectId(owner_id)}, {"username": 1})
            if owner_user:
                owner_username = owner_user["username"]
        except errors.InvalidId:
            pass
    enhanced_data["owner_username"] = owner_username

    enhanced_data["trip_name"] = enhanced_data["title"]

    # --- FIX: Convert all ObjectIds to strings for JSON serialization ---
    if "_id" in enhanced_data and isinstance(enhanced_data["_id"], ObjectId):
        enhanced_data["_id"] = str(enhanced_data["_id"])

    if "created_by" in enhanced_data and isinstance(
        enhanced_data["created_by"], ObjectId
    ):
        enhanced_data["created_by"] = str(enhanced_data["created_by"])

    # Also convert the 'members' list to strings.
    if "members" in enhanced_data:
        enhanced_data["members"] = [
            str(member_id) for member_id in enhanced_data["members"]
        ]
    # --- END FIX ---

    return enhanced_data


@trips_bp.route("/", methods=["POST"])
@jwt_required()
def create_trip():
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    data = v.json_body()
    title = v.text(data.get("title"), "title", v.MAX_TITLE)
    destination = v.text(data.get("destination"), "destination", v.MAX_SHORT_TEXT)
    arrival = v.text(data.get("arrival"), "arrival", 40)
    departure = v.text(data.get("departure"), "departure", 40)
    description = v.text(data.get("description"), "description", v.MAX_LONG_TEXT) or ""
    member_emails = _invite_emails(data.get("memberEmails"))
    is_public = bool(v.boolean(data.get("is_public"), "is_public"))
    cover_image_url = v.url(data.get("cover_image_url"), "cover_image_url") or ""
    budget = v.number(data.get("budget"), "budget")

    if not all([title, destination, arrival, departure]):
        return (
            jsonify(
                {
                    "error": "Missing required fields (title, destination, arrival, departure)"
                }
            ),
            400,
        )

    try:
        datetime.fromisoformat(arrival.replace("Z", "+00:00"))
        datetime.fromisoformat(departure.replace("Z", "+00:00"))
    except ValueError:
        return jsonify({"error": "Invalid date format. Use YYYY-MM-DD."}), 400

    # People named at creation get an invite to accept, the same as the
    # invite endpoints, instead of being added to someone's trip unasked.
    invited_user_ids = []
    for email in member_emails:
        user_to_invite = db.users.find_one({"email": email})
        if user_to_invite and user_to_invite["_id"] != user_id:
            invited_user_ids.append(user_to_invite["_id"])
    invited_user_ids = list(dict.fromkeys(invited_user_ids))

    new_trip = Trip(
        title=title,
        created_by=user_id,
        arrival=arrival,
        departure=departure,
        destination=destination,
        description=description,
        members=[user_id],
        member_emails=member_emails,
        is_public=is_public,
        cover_image_url=cover_image_url,
        budget=budget,
    )

    trip_doc = new_trip.to_dict()
    trip_doc["pending_invitations"] = invited_user_ids
    result = db.trips.insert_one(trip_doc)
    new_trip._id = result.inserted_id

    for invited_id in invited_user_ids:
        db.users.update_one(
            {"_id": invited_id}, {"$addToSet": {"pending_invitations": new_trip._id}}
        )

    enhanced_trip = enhance_trip_data(db, new_trip.to_dict())

    return jsonify({"message": "Trip created successfully", "trip": enhanced_trip}), 201


@trips_bp.route("/pending-invites", methods=["GET"])
@jwt_required()
def get_pending_trip_invites():
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    user_doc = db.users.find_one({"_id": user_id})
    if not user_doc:
        return jsonify({"error": "User not found"}), 404

    pending_ids = user_doc.get("pending_invitations", [])

    if not pending_ids:
        return jsonify([]), 200

    trips_cursor = db.trips.find({"_id": {"$in": pending_ids}})

    enhanced_invites = []
    for trip_doc in trips_cursor:
        enhanced_trip = enhance_trip_data(db, trip_doc)

        invite_info = {
            "id": enhanced_trip["_id"],
            "trip_id": enhanced_trip["_id"],
            "trip_name": enhanced_trip["title"],
            "title": enhanced_trip["title"],
            "owner_username": enhanced_trip["owner_username"],
            "destination": enhanced_trip.get("destination"),
            "arrival": enhanced_trip.get("arrival"),
            "departure": enhanced_trip.get("departure"),
        }
        enhanced_invites.append(invite_info)

    return jsonify(enhanced_invites), 200


@trips_bp.route("/<trip_id>/accept-invite", methods=["POST"])
@jwt_required()
def accept_trip_invite(trip_id):
    db = current_app.db
    current_user_id = get_user_object_id()

    try:
        trip_obj_id = ObjectId(trip_id)
    except errors.InvalidId:
        return jsonify({"error": "Invalid trip ID"}), 400

    user_doc = db.users.find_one({"_id": current_user_id})
    if not user_doc:
        return jsonify({"error": "User not found"}), 404

    if trip_obj_id not in user_doc.get("pending_invitations", []):
        return jsonify({"error": "No pending invite for this trip"}), 403

    db.trips.update_one(
        {"_id": trip_obj_id},
        {
            "$addToSet": {"members": current_user_id},
            "$pull": {"pending_invitations": current_user_id},
        },
    )

    db.users.update_one(
        {"_id": current_user_id}, {"$pull": {"pending_invitations": trip_obj_id}}
    )

    return jsonify({"message": "Trip invite accepted"}), 200


@trips_bp.route("/<trip_id>", methods=["GET"])
@jwt_required()
def get_trip(trip_id):
    db = current_app.db
    user_id = get_user_object_id()
    try:
        trip_obj_id = ObjectId(trip_id)
    except errors.InvalidId:
        return jsonify({"error": "Invalid trip ID"}), 400

    trip = db.trips.find_one({"_id": trip_obj_id})
    if not trip or user_id not in trip.get("members", []):
        return jsonify({"error": "Trip not found or unauthorized"}), 404

    return jsonify(enhance_trip_data(db, trip))


# New places looked up per map request. Nominatim allows one lookup a second,
# so this keeps a request short; the frontend asks again while "pending" > 0.
MAP_LOOKUPS_PER_REQUEST = 4


@trips_bp.route("/<trip_id>/map", methods=["GET"])
@jwt_required()
def get_trip_map(trip_id):
    """Itinerary stops with coordinates, in visiting order, for the map view."""
    db = current_app.db
    user_id = get_user_object_id()
    try:
        trip_obj_id = ObjectId(trip_id)
    except errors.InvalidId:
        return jsonify({"error": "Invalid trip ID"}), 400

    trip = db.trips.find_one({"_id": trip_obj_id})
    if not trip or user_id not in trip.get("members", []):
        return jsonify({"error": "Trip not found or unauthorized"}), 404

    destination = trip.get("destination", "")
    budget = MAP_LOOKUPS_PER_REQUEST
    unavailable = False

    def lookup(query):
        """Coordinates for query, spending the lookup budget only on cache misses.
        Returns (point, deferred)."""
        nonlocal budget, unavailable
        if not query:
            return None, False
        cached = geocode.is_cached(db, query)
        if not cached and (unavailable or budget <= 0):
            return None, True
        try:
            point = geocode.geocode(db, query)
        except geocode.GeocodeUnavailable as exc:
            current_app.logger.warning("Geocoding failed for %r: %s", query, exc)
            unavailable = True
            return None, True
        if not cached:
            budget -= 1
        return point, False

    center = None
    if trip.get("lat") is not None and trip.get("lng") is not None:
        center = {"lat": trip["lat"], "lng": trip["lng"]}
    elif destination:
        point, _ = lookup(destination)
        if point:
            center = {"lat": point[0], "lng": point[1]}
            db.trips.update_one({"_id": trip_obj_id}, {"$set": {"lat": point[0], "lng": point[1]}})

    stops, unplaced, pending = [], [], 0
    for event in db.events.find({"trip_id": trip_obj_id}).sort("start_time", 1):
        info = {
            "_id": str(event["_id"]),
            "title": event.get("title", ""),
            "type": event.get("type", "activity"),
            "location": event.get("location", ""),
            "start_time": event.get("start_time"),
        }
        if isinstance(info["start_time"], datetime):
            info["start_time"] = info["start_time"].isoformat()
        if not info["location"]:
            continue
        if event.get("lat") is not None and event.get("lng") is not None:
            stops.append({**info, "lat": event["lat"], "lng": event["lng"]})
            continue
        point, deferred = lookup(geocode.place_query(info["location"], destination))
        if point:
            db.events.update_one({"_id": event["_id"]}, {"$set": {"lat": point[0], "lng": point[1]}})
            stops.append({**info, "lat": point[0], "lng": point[1]})
        elif deferred:
            pending += 1
        else:
            unplaced.append(info)

    return jsonify(
        {
            "center": center,
            "stops": stops,
            "unplaced": unplaced,
            "pending": pending,
            "unavailable": unavailable,
        }
    )


# In app/routes/trips.py


@trips_bp.route("/<trip_id>", methods=["PUT"])
@jwt_required()
def update_trip(trip_id):
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        trip_obj_id = ObjectId(trip_id)
    except errors.InvalidId:
        return jsonify({"error": "Invalid trip ID"}), 400

    trip_to_update = db.trips.find_one({"_id": trip_obj_id})
    if not trip_to_update:
        return jsonify({"error": "Trip not found"}), 404

    if trip_to_update.get("created_by") != user_id:
        return jsonify({"error": "You are not authorized to edit this trip"}), 403

    data = v.json_body()
    update_fields = {key: clean(data[key]) for key, clean in TRIP_FIELDS.items() if key in data}
    # Dates are compared as strings on the dashboard, so never store a null.
    for key in ("arrival", "departure", "title", "destination"):
        if key in update_fields and not update_fields[key]:
            raise v.ValidationError(f"'{key}' can't be empty")

    if not update_fields:
        return jsonify({"error": "No update fields provided"}), 400

    update = {"$set": update_fields}
    if "destination" in update_fields and update_fields["destination"] != trip_to_update.get("destination"):
        # Map pins were looked up within the old destination; drop them so
        # the map finds the places again for the new one.
        update["$unset"] = {"lat": "", "lng": ""}
        db.events.update_many({"trip_id": trip_obj_id}, {"$unset": {"lat": "", "lng": ""}})
    db.trips.update_one({"_id": trip_obj_id}, update)

    updated_trip = db.trips.find_one({"_id": trip_obj_id})
    return jsonify(enhance_trip_data(db, updated_trip))


@trips_bp.route("/my-trips", methods=["GET"])
@jwt_required()
def get_user_trips():
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    trips = list(db.trips.find({"members": user_id}).sort("arrival", 1))
    return jsonify([enhance_trip_data(db, trip) for trip in trips])


@trips_bp.route("/dashboard-stats", methods=["GET"])
@jwt_required()
def get_dashboard_stats():
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    now_iso = datetime.utcnow().isoformat()

    all_trips_cursor = db.trips.find({"members": user_id})
    all_trips = list(all_trips_cursor)

    upcoming = [t for t in all_trips if t["arrival"] > now_iso]
    active = [
        t for t in all_trips if t["arrival"] <= now_iso and t["departure"] >= now_iso
    ]
    past = [t for t in all_trips if t["departure"] < now_iso]

    owned = [t for t in all_trips if t.get("created_by") == user_id]

    return jsonify(
        {
            "total_trips": len(all_trips),
            "upcoming_trips": len(upcoming),
            "active_trips": len(active),
            "past_trips": len(past),
            "owned_trips": len(owned),
            "member_trips": len(all_trips) - len(owned),
        }
    )


@trips_bp.route("/<trip_id>", methods=["DELETE"])
@jwt_required()
def delete_trip(trip_id):
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        trip_obj_id = ObjectId(trip_id)
    except errors.InvalidId:
        return jsonify({"error": "Invalid trip ID format"}), 400

    # Security: Find the trip and ensure the current user is the owner
    trip_to_delete = db.trips.find_one({"_id": trip_obj_id})
    if not trip_to_delete:
        return jsonify({"error": "Trip not found"}), 404

    if trip_to_delete.get("created_by") != user_id:
        return jsonify({"error": "You are not authorized to delete this trip"}), 403

    # Proceed with deletion
    db.trips.delete_one({"_id": trip_obj_id})

    # Also delete all events associated with this trip for data integrity
    db.events.delete_many({"trip_id": trip_obj_id})
    db.proposals.delete_many({"trip_id": trip_obj_id})
    db.expenses.delete_many({"trip_id": trip_obj_id})

    return (
        jsonify({"message": "Trip and all associated events deleted successfully"}),
        200,
    )


@trips_bp.route("/<trip_id>/invite", methods=["POST"])
@jwt_required()
@limiter.limit("20 per minute; 200 per day")
def invite_user_by_email(trip_id):
    """
    Invites a user to a trip by their email address.
    """
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        trip_obj_id = ObjectId(trip_id)
    except errors.InvalidId:
        return jsonify({"error": "Invalid trip ID"}), 400

    # Ensure the user sending the invite is a member of the trip
    trip = db.trips.find_one({"_id": trip_obj_id, "members": user_id})
    if not trip:
        return jsonify({"error": "Trip not found or you are not a member"}), 404

    data = v.json_body()
    if not data.get("email"):
        return jsonify({"error": "Email of user to invite is required"}), 400
    email_to_invite = v.email(data.get("email"))

    # Find the user to be invited by email
    user_to_invite = db.users.find_one({"email": email_to_invite})
    if not user_to_invite:
        return jsonify({"error": f"User with email '{email_to_invite}' not found"}), 404

    invited_user_id = user_to_invite["_id"]

    # Check if the user is already a member or has a pending invite
    if invited_user_id in trip.get("members", []):
        return jsonify({"error": "User is already a member of this trip"}), 409
    if invited_user_id in trip.get("pending_invitations", []):
        return (
            jsonify({"error": "User already has a pending invitation for this trip"}),
            409,
        )

    # Add the invite to the trip's pending invitations
    db.trips.update_one(
        {"_id": trip_obj_id}, {"$addToSet": {"pending_invitations": invited_user_id}}
    )
    # Also add the trip ID to the user's pending invitations
    db.users.update_one(
        {"_id": invited_user_id}, {"$addToSet": {"pending_invitations": trip_obj_id}}
    )

    return (
        jsonify(
            {
                "message": f"Invitation sent to {user_to_invite.get('username', user_to_invite['email'])}"
            }
        ),
        200,
    )


@trips_bp.route("/<trip_id>/invite_by_username", methods=["POST"])
@jwt_required()
@limiter.limit("20 per minute; 200 per day")
def invite_user_by_username(trip_id):
    """
    Invites a user to a trip by their username.
    """
    db = current_app.db
    user_id = get_user_object_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401

    try:
        trip_obj_id = ObjectId(trip_id)
    except errors.InvalidId:
        return jsonify({"error": "Invalid trip ID"}), 400

    # Ensure the user sending the invite is a member of the trip
    trip = db.trips.find_one({"_id": trip_obj_id, "members": user_id})
    if not trip:
        return jsonify({"error": "Trip not found or you are not a member"}), 404

    data = v.json_body()
    if not data.get("username"):
        return jsonify({"error": "Username of user to invite is required"}), 400
    username_to_invite = v.text(data.get("username"), "username", v.MAX_USERNAME, required=True)

    # Find the user to be invited by username
    user_to_invite = db.users.find_one({"username": username_to_invite})
    if not user_to_invite:
        return jsonify({"error": f"User '{username_to_invite}' not found."}), 404

    invited_user_id = user_to_invite["_id"]

    # Check if the user is already a member or has a pending invite
    if invited_user_id in trip.get("members", []):
        return jsonify({"error": "User is already a member of this trip"}), 409
    if invited_user_id in trip.get("pending_invitations", []):
        return (
            jsonify({"error": "User already has a pending invitation for this trip"}),
            409,
        )

    # Add the invite to the trip's pending invitations
    db.trips.update_one(
        {"_id": trip_obj_id}, {"$addToSet": {"pending_invitations": invited_user_id}}
    )
    # Also add the trip ID to the user's pending invitations
    db.users.update_one(
        {"_id": invited_user_id}, {"$addToSet": {"pending_invitations": trip_obj_id}}
    )

    return jsonify({"message": f"Invitation sent to {user_to_invite['username']}"}), 200
