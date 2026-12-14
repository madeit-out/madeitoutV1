"""Flight and hotel search endpoints.

Provider keys stay on the server (see App/travel_search.py). Without them,
search answers with labelled demo results, so the guest demo always works.
"""

import os

from bson import ObjectId, errors
from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required

from .. import limiter
from ..geocode import GeocodeUnavailable, geocode
from ..models.event import Event
from ..travel_search import (
    TravelSearchError,
    demo_flights,
    demo_hotels,
    flight_events,
    hotel_events,
    parse_flight_query,
    parse_hotel_query,
    search_duffel,
    search_liteapi,
)

travel_bp = Blueprint("travel", __name__)


def _user_id():
    try:
        return ObjectId(get_jwt_identity())
    except (errors.InvalidId, TypeError):
        return None


def _iso(query):
    return {k: (v.isoformat() if hasattr(v, "isoformat") else v) for k, v in query.items()}


@travel_bp.errorhandler(TravelSearchError)
def _search_error(err):
    return jsonify({"error": err.message}), err.status


@travel_bp.route("/status", methods=["GET"])
@jwt_required()
def status():
    """Which providers are live, so the page can label demo results up front."""
    return jsonify(
        {
            "flights": "duffel" if os.getenv("DUFFEL_ACCESS_TOKEN") else "demo",
            "hotels": "liteapi" if os.getenv("LITEAPI_API_KEY") else "demo",
        }
    )


@travel_bp.route("/flights", methods=["GET"])
@jwt_required()
@limiter.limit("20 per minute")
def flights():
    """GET ?origin=LIS&destination=JFK&departure_date=YYYY-MM-DD[&return_date][&adults][&cabin_class]"""
    query = parse_flight_query(request.args)
    token = os.getenv("DUFFEL_ACCESS_TOKEN")
    if token:
        offers, source = search_duffel(query, token), "duffel"
    else:
        offers, source = demo_flights(query), "demo"
    return jsonify({"source": source, "query": _iso(query), "offers": offers})


@travel_bp.route("/hotels", methods=["GET"])
@jwt_required()
@limiter.limit("20 per minute")
def hotels():
    """GET ?destination=Lisbon, Portugal&checkin=YYYY-MM-DD&checkout=YYYY-MM-DD[&adults]"""
    query = parse_hotel_query(request.args)
    api_key = os.getenv("LITEAPI_API_KEY")
    if not api_key:
        return jsonify({"source": "demo", "query": _iso(query), "hotels": demo_hotels(query)})
    try:
        point = geocode(current_app.db, query["destination"])
    except GeocodeUnavailable:
        raise TravelSearchError("Couldn't look up that city right now. Try again.", 502) from None
    if not point:
        raise TravelSearchError("We couldn't find that city. Try adding the country.", 404)
    results = search_liteapi(query, api_key, point)
    return jsonify({"source": "liteapi", "query": _iso(query), "hotels": results})


@travel_bp.route("/trips/<trip_id>/add", methods=["POST"])
@jwt_required()
@limiter.limit("30 per minute")
def add_to_trip(trip_id):
    """Save a search result into a trip's itinerary.

    Body: {"kind": "flight" | "hotel", "source": "duffel" | "liteapi" | "demo",
    "item": <a result from /flights or /hotels; hotels also carry checkin/checkout>}
    """
    user_id = _user_id()
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
    try:
        trip_obj_id = ObjectId(trip_id)
    except errors.InvalidId:
        return jsonify({"error": "Invalid trip ID"}), 400
    db = current_app.db
    if not db.trips.find_one({"_id": trip_obj_id, "members": user_id}, {"_id": 1}):
        return jsonify({"error": "Trip not found or you are not a member"}), 404

    data = request.get_json(silent=True) or {}
    source = "demo" if data.get("source") not in ("duffel", "liteapi") else data["source"]
    kind = data.get("kind")
    if kind == "flight":
        drafts = flight_events(data.get("item"), source)
    elif kind == "hotel":
        drafts = hotel_events(data.get("item"), source)
    else:
        return jsonify({"error": "kind must be 'flight' or 'hotel'"}), 400

    docs = [
        Event.from_dict({**d, "trip_id": trip_obj_id, "created_by": user_id}).to_dict()
        for d in drafts
    ]
    db.events.insert_many(docs)
    return jsonify({"events": [Event.from_dict(d).to_json() for d in docs]}), 201
