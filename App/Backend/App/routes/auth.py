import os
import secrets
import time

import requests  # <-- FIX: Add this import
from bson import ObjectId
from flask import Blueprint, current_app, jsonify, redirect, request, session
from flask_jwt_extended import create_access_token, get_jwt_identity, jwt_required

from .. import limiter
from .. import validation as v
from ..models.user import User

auth_bp = Blueprint("auth", __name__)

MIN_PASSWORD_LENGTH = 8

# One-time exchange codes for the OAuth redirect, so the JWT never has to
# ride in a URL (browser history / referrer headers). Single-process only —
# fine for this app's current deployment, but wouldn't survive multiple
# gunicorn workers without moving this to Mongo/Redis.
_oauth_exchange_codes = {}
_OAUTH_CODE_TTL_SECONDS = 60


def _issue_oauth_exchange_code(user_id):
    code = secrets.token_urlsafe(32)
    _oauth_exchange_codes[code] = (user_id, time.time() + _OAUTH_CODE_TTL_SECONDS)
    return code


def _consume_oauth_exchange_code(code):
    entry = _oauth_exchange_codes.pop(code, None)
    if not entry:
        return None
    user_id, expires_at = entry
    if time.time() > expires_at:
        return None
    return user_id


@auth_bp.route("/register", methods=["POST"])
@limiter.limit("10 per minute; 50 per hour")
def register():
    db = current_app.db
    bcrypt = current_app.extensions["bcrypt"]
    data = request.get_json(silent=True)

    if not isinstance(data, dict) or not all(
        data.get(k) for k in ("username", "email", "password")
    ):
        return jsonify({"error": "Missing required fields"}), 400

    username = v.username(data["username"])
    email = v.email(data["email"])
    password = v.password(data["password"])
    if len(password) < MIN_PASSWORD_LENGTH:
        return (
            jsonify(
                {
                    "error": f"Password must be at least {MIN_PASSWORD_LENGTH} characters long"
                }
            ),
            400,
        )

    if db.users.find_one({"email": email}):
        return jsonify({"error": "Email already exists"}), 409

    hashed_pw = bcrypt.generate_password_hash(password).decode("utf-8")
    new_user = User(username=username, email=email, password=hashed_pw)

    db.users.insert_one(new_user.to_mongo_dict())

    access_token = create_access_token(identity=str(new_user._id))

    return (
        jsonify(
            {
                "message": "User registered successfully",
                "access_token": access_token,
                "user": new_user.to_dict(),
            }
        ),
        201,
    )


@auth_bp.route("/login", methods=["POST"])
@limiter.limit("10 per minute; 100 per hour")
def login():
    db = current_app.db
    bcrypt = current_app.extensions["bcrypt"]
    data = request.get_json(silent=True)

    if not isinstance(data, dict) or not data.get("email") or not data.get("password"):
        return jsonify({"error": "Email and password are required"}), 400

    # Strings only: a JSON object here ({"$ne": null}) would be a NoSQL
    # injection into the user lookup.
    email = v.text(data["email"], "email", v.MAX_EMAIL, required=True).lower()
    password = v.password(data["password"])

    user_data = db.users.find_one({"email": email})
    if not user_data or not user_data.get("password"):
        # No account, or a Google-only account with no password to check.
        return jsonify({"error": "Invalid email or password"}), 401

    user = User.from_dict(user_data)
    # Passwords are stored as typed. Older logins stripped spaces, so accept
    # the stripped form too rather than lock anyone out.
    if not bcrypt.check_password_hash(user.password, password) and not (
        password.strip() != password
        and bcrypt.check_password_hash(user.password, password.strip())
    ):
        return jsonify({"error": "Invalid email or password"}), 401

    access_token = create_access_token(identity=str(user._id))

    return jsonify({"access_token": access_token, "user": user.to_dict()}), 200


@auth_bp.route("/demo", methods=["POST"])
@limiter.limit("5 per minute; 30 per hour")
def demo_login():
    """Start a guest session with a private, pre-filled demo account."""
    from ..demo import cleanup_expired_demos, create_demo_account

    db = current_app.db
    bcrypt = current_app.extensions["bcrypt"]

    cleanup_expired_demos(db)
    # Demo users never sign in with a password, so store a hash of a random one.
    unusable_hash = bcrypt.generate_password_hash(secrets.token_urlsafe(32)).decode(
        "utf-8"
    )
    user_doc = create_demo_account(db, unusable_hash)
    user = User.from_dict(user_doc)
    access_token = create_access_token(identity=str(user._id))
    return jsonify({"access_token": access_token, "user": user.to_dict()}), 201


@auth_bp.route("/me", methods=["GET"])
@jwt_required()
def get_current_user():
    db = current_app.db
    user_id = get_jwt_identity()
    user_data = db.users.find_one({"_id": ObjectId(user_id)})
    if not user_data:
        return jsonify({"error": "User not found"}), 404

    user = User.from_dict(user_data)
    user_json = user.to_dict()

    # Find pending invites for this user
    pending_invites = db.trips.find({"pending_invitations": ObjectId(user_id)})
    pending_invite_details = []

    for trip in pending_invites:
        # **FIX: Add a safety check for the trip owner**
        inviter_user = db.users.find_one({"_id": trip.get("created_by")}, {"username": 1})
        inviter_username = (
            inviter_user.get("username") if inviter_user else "Unknown User"
        )

        pending_invite_details.append(
            {
                "trip_id": str(trip["_id"]),
                "trip_title": trip.get("title", "Untitled Trip"),
                "inviter_username": inviter_username,
            }
        )

    user_json["pending_invite_details"] = pending_invite_details
    return jsonify(user_json), 200


@auth_bp.route("/me", methods=["PUT"])
@jwt_required()
@limiter.limit("30 per minute")
def update_current_user():
    db = current_app.db
    user_id = get_jwt_identity()
    data = v.json_body()
    cleaners = {
        "username": lambda value: v.username(value, required=False),
        "bio": lambda value: v.text(value, "bio", 500),
        "profile_picture_url": lambda value: v.url(value, "profile_picture_url"),
    }
    update_fields = {
        key: clean(data[key]) for key, clean in cleaners.items() if key in data
    }
    update_fields = {k: val for k, val in update_fields.items() if val is not None}
    if not update_fields:
        return jsonify({"error": "No fields to update provided"}), 400
    if "username" in update_fields:
        existing_user = db.users.find_one(
            {"username": update_fields["username"], "_id": {"$ne": ObjectId(user_id)}}
        )
        if existing_user:
            return jsonify({"error": "Username is already taken"}), 409
    db.users.update_one({"_id": ObjectId(user_id)}, {"$set": update_fields})
    updated_user_data = db.users.find_one({"_id": ObjectId(user_id)})
    user = User.from_dict(updated_user_data)
    return jsonify({"message": "Profile updated successfully", "user": user.to_dict()})


# Google's OpenID discovery document rarely changes — Google's own docs
# recommend caching it rather than refetching on every login. Simple
# in-memory TTL cache, single-process (matches the OAuth exchange-code
# store above).
_google_provider_cfg_cache = {"value": None, "expires_at": 0}
_GOOGLE_DISCOVERY_CACHE_TTL_SECONDS = 24 * 60 * 60


def _get_google_provider_cfg():
    if time.time() < _google_provider_cfg_cache["expires_at"]:
        return _google_provider_cfg_cache["value"]

    google_provider_cfg = requests.get(current_app.google_discovery_url, timeout=10).json()
    _google_provider_cfg_cache["value"] = google_provider_cfg
    _google_provider_cfg_cache["expires_at"] = (
        time.time() + _GOOGLE_DISCOVERY_CACHE_TTL_SECONDS
    )
    return google_provider_cfg


# Google OAuth Routes
@auth_bp.route("/google_login")
def google_login():
    google_provider_cfg = _get_google_provider_cfg()
    authorization_endpoint = google_provider_cfg["authorization_endpoint"]
    # OAuth "state" ties the callback to this browser, so an attacker can't
    # log a victim into the attacker's account (login CSRF).
    state = secrets.token_urlsafe(32)
    session["oauth_state"] = state
    request_uri = current_app.google_oauth_client.prepare_request_uri(
        authorization_endpoint,
        redirect_uri=request.base_url + "/callback",
        scope=["openid", "email", "profile"],
        state=state,
    )
    return redirect(request_uri)


@auth_bp.route("/google_login/callback")
def google_login_callback():
    db = current_app.db
    expected_state = session.pop("oauth_state", None)
    state = request.args.get("state")
    if not expected_state or not state or not secrets.compare_digest(state, expected_state):
        return jsonify({"error": "Invalid or expired sign-in attempt. Please try again."}), 400
    code = request.args.get("code")
    if not code:
        return jsonify({"error": "Failed to authenticate with Google"}), 400
    google_provider_cfg = _get_google_provider_cfg()
    token_endpoint = google_provider_cfg["token_endpoint"]
    token_response = current_app.google_oauth_client.prepare_token_request(
        token_endpoint,
        authorization_response=request.url,
        redirect_url=request.base_url,
        code=code,
    )
    token_response = requests.post(
        token_response[0],
        headers=token_response[1],
        data=token_response[2],
        auth=(
            os.environ.get("GOOGLE_CLIENT_ID"),
            os.environ.get("GOOGLE_CLIENT_SECRET"),
        ),
        timeout=10,
    )
    current_app.google_oauth_client.parse_request_body_response(token_response.text)
    userinfo_endpoint = google_provider_cfg["userinfo_endpoint"]
    uri, headers, body = current_app.google_oauth_client.add_token(userinfo_endpoint)
    userinfo_response = requests.get(uri, headers=headers, timeout=10).json()
    if userinfo_response.get("email_verified"):
        email = userinfo_response["email"]
        username = userinfo_response.get("given_name", email.split("@")[0])
        existing_user = db.users.find_one({"email": email})
        if not existing_user:
            new_user = User(username=username, email=email, password=None)
            db.users.insert_one(new_user.to_mongo_dict())
            user_id = new_user._id
        else:
            user_id = existing_user["_id"]
        # Don't put the JWT itself in the redirect URL — it would end up in
        # browser history and any Referer header the next page sends. Hand
        # back a short-lived one-time code instead; the frontend trades it
        # for the real access token via POST /api/auth/exchange.
        exchange_code = _issue_oauth_exchange_code(str(user_id))
        frontend_url = os.environ.get("FRONTEND_URL", "http://localhost:5173")
        return redirect(f"{frontend_url}/auth/callback?code={exchange_code}")
    return jsonify({"error": "Failed to authenticate with Google"}), 400


@auth_bp.route("/exchange", methods=["POST"])
@limiter.limit("10 per minute")
def exchange_oauth_code():
    """Trade a one-time OAuth redirect code for a real access token."""
    db = current_app.db
    data = request.get_json(silent=True)
    code = data.get("code") if isinstance(data, dict) else None
    if not isinstance(code, str) or not code:
        return jsonify({"error": "Missing code"}), 400

    user_id = _consume_oauth_exchange_code(code)
    if not user_id:
        return jsonify({"error": "Invalid or expired code"}), 400

    user_data = db.users.find_one({"_id": ObjectId(user_id)})
    if not user_data:
        return jsonify({"error": "User not found"}), 404

    user = User.from_dict(user_data)
    access_token = create_access_token(identity=str(user._id))
    return jsonify({"access_token": access_token, "user": user.to_dict()}), 200
