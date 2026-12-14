"""AI trip builder endpoints.

The Gemini key lives only on the server (GEMINI_API_KEY). The browser sends a
plain-language request, gets back an editable draft, and posts the reviewed
draft back to be saved as a trip.
"""

import os

from bson import ObjectId, errors
from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required

from .. import limiter
from ..ai_trip_builder import (
    TripBuilderError,
    check_and_count_usage,
    generate_draft,
    normalize_draft,
    parse_start_date,
    save_draft,
)
from .trips import enhance_trip_data

ai_bp = Blueprint("ai", __name__)


def _current_user():
    try:
        user_id = ObjectId(get_jwt_identity())
    except (errors.InvalidId, TypeError):
        return None
    return current_app.db.users.find_one({"_id": user_id}, {"role": 1})


@ai_bp.errorhandler(TripBuilderError)
def _builder_error(err):
    return jsonify({"error": err.message}), err.status


@ai_bp.route("/trip-draft", methods=["POST"])
@jwt_required()
@limiter.limit("6 per minute")
def draft_trip():
    """Turn {"prompt": "4 days in Lisbon, mid budget", "start_date"?} into a trip draft."""
    user = _current_user()
    if not user:
        return jsonify({"error": "Unauthorized"}), 401

    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        current_app.logger.error("GEMINI_API_KEY is not set")
        return jsonify({"error": "The AI trip builder isn't set up on this server yet."}), 503

    data = request.get_json(silent=True) or {}
    prompt = data.get("prompt")
    if not isinstance(prompt, str):
        return jsonify({"error": "A 'prompt' string is required"}), 400
    start_date = parse_start_date(data.get("start_date"))

    remaining = check_and_count_usage(current_app.db, user)
    draft = generate_draft(prompt, start_date, api_key)
    return jsonify({"draft": draft, "remaining_today": remaining}), 200


@ai_bp.route("/trip-draft/save", methods=["POST"])
@jwt_required()
@limiter.limit("20 per minute")
def save_trip_draft():
    """Save a reviewed (and possibly edited) draft as a trip with its events."""
    user = _current_user()
    if not user:
        return jsonify({"error": "Unauthorized"}), 401

    data = request.get_json(silent=True) or {}
    raw = data.get("draft")
    start_date = parse_start_date((raw or {}).get("start_date") if isinstance(raw, dict) else None)
    draft = normalize_draft(raw, start_date)

    trip_doc, event_count = save_draft(current_app.db, user["_id"], draft)
    return (
        jsonify(
            {
                "trip": enhance_trip_data(current_app.db, trip_doc),
                "events_created": event_count,
            }
        ),
        201,
    )
