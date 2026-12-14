"""Small input validators for request bodies.

Every value that reaches a MongoDB query or document goes through one of
these first, so a JSON object can never stand in for a string (the classic
NoSQL injection, e.g. {"email": {"$ne": null}}), and oversized or malformed
values are rejected with a 400 instead of being stored or crashing a route.
"""

import re
from datetime import datetime
from urllib.parse import urlparse

from flask import jsonify, request

USERNAME_RE = re.compile(r"^[\w.\- ]+$")

MAX_EMAIL = 254
MAX_USERNAME = 40
MAX_PASSWORD = 128  # bcrypt only reads 72 bytes; anything far beyond is abuse
MAX_TITLE = 120
MAX_SHORT_TEXT = 200
MAX_LONG_TEXT = 5000
MAX_URL = 2048
MAX_INVITES = 50

# The frontend and AI builder use activity/food/lodging/transport/flight; a few
# extra names are accepted so older data and future types still validate.
EVENT_TYPES = {
    "activity", "food", "lodging", "transport", "flight", "hotel", "restaurant", "other",
}
EVENT_STATUSES = {"planned", "booked", "confirmed", "cancelled", "done"}


class ValidationError(ValueError):
    def __init__(self, message):
        super().__init__(message)
        self.message = message


def register_error_handler(app):
    @app.errorhandler(ValidationError)
    def _validation_error(err):
        return jsonify({"error": err.message}), 400


def json_body():
    """The request's JSON object, or a 400 if the body isn't one."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValidationError("Request body must be a JSON object")
    return data


def text(value, field, max_len, required=False, allow_empty=True):
    if value is None:
        if required:
            raise ValidationError(f"'{field}' is required")
        return None
    if not isinstance(value, str):
        raise ValidationError(f"'{field}' must be a string")
    value = value.strip()
    if required and not value:
        raise ValidationError(f"'{field}' is required")
    if not allow_empty and not value:
        raise ValidationError(f"'{field}' can't be empty")
    if len(value) > max_len:
        raise ValidationError(f"'{field}' must be at most {max_len} characters")
    return value


def _looks_like_email(value):
    """name@domain.tld, checked without a backtracking regex (no ReDoS)."""
    if any(ch.isspace() for ch in value) or value.count("@") != 1:
        return False
    local, domain = value.split("@")
    labels = domain.split(".")
    return bool(local) and len(labels) >= 2 and all(labels)


def email(value, field="email", required=True):
    value = text(value, field, MAX_EMAIL, required=required)
    if value is None:
        return None
    value = value.lower()
    if not _looks_like_email(value):
        raise ValidationError(f"'{field}' must be a valid email address")
    return value


def username(value, field="username", required=True):
    value = text(value, field, MAX_USERNAME, required=required, allow_empty=False)
    if value is not None and not USERNAME_RE.match(value):
        raise ValidationError(
            f"'{field}' can only contain letters, numbers, spaces, dots, dashes and underscores"
        )
    return value


def password(value, field="password"):
    # Not stripped: spaces are legal password characters.
    if not isinstance(value, str) or not value:
        raise ValidationError(f"'{field}' is required")
    if len(value) > MAX_PASSWORD:
        raise ValidationError(f"'{field}' must be at most {MAX_PASSWORD} characters")
    return value


def url(value, field):
    """An http(s) URL or empty string. Blocks javascript:, data: and friends."""
    value = text(value, field, MAX_URL)
    if not value:
        return value
    parsed = urlparse(value)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValidationError(f"'{field}' must be an http(s) URL")
    return value


def iso_datetime(value, field, required=False):
    value = text(value, field, 40, required=required)
    if not value:
        return value
    try:
        datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValidationError(f"'{field}' must be an ISO date like 2026-05-01") from exc
    return value


def number(value, field, minimum=0, maximum=10_000_000):
    if value is None or value == "":
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        raise ValidationError(f"'{field}' must be a number")
    try:
        result = float(value)
    except ValueError as exc:
        raise ValidationError(f"'{field}' must be a number") from exc
    if not (minimum <= result <= maximum):
        raise ValidationError(f"'{field}' must be between {minimum} and {maximum}")
    return int(result) if result.is_integer() else result


def boolean(value, field):
    if value is None:
        return None
    if not isinstance(value, bool):
        raise ValidationError(f"'{field}' must be true or false")
    return value


def choice(value, field, allowed):
    value = text(value, field, MAX_SHORT_TEXT)
    if value and value not in allowed:
        raise ValidationError(f"'{field}' must be one of: {', '.join(sorted(allowed))}")
    return value
