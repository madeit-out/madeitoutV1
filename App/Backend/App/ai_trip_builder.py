"""AI trip builder.

Turns a one-line request such as "4 days in Lisbon, mid budget" into a full,
editable trip draft using Gemini, then saves a reviewed draft as a real trip
with its itinerary events.

Gemini is asked for JSON that follows TRIP_DRAFT_SCHEMA, but nothing it
returns is trusted as-is: every draft (fresh from the model, or edited and
sent back by the browser) goes through normalize_draft(), which clamps sizes,
fixes times and dates and drops anything malformed.
"""

import json
import os
import re
from datetime import date, datetime, timedelta

import requests

DEFAULT_GEMINI_API_URL = (
    "https://generativelanguage.googleapis.com/v1beta/models/"
    "gemini-3.6-flash:generateContent"
)

MAX_PROMPT_CHARS = 500
MAX_DAYS = 14
MAX_EVENTS_PER_DAY = 8
MAX_TEXT = 200
MAX_NOTES = 500
EVENT_TYPES = ("activity", "food", "lodging", "transport", "flight")

# Daily generation caps per account, so a public demo can't run up the bill.
DAILY_LIMIT = 30
DEMO_DAILY_LIMIT = 5

_TIME_RE = re.compile(r"^([01]?\d|2[0-3]):([0-5]\d)$")

TRIP_DRAFT_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string", "description": "Short, catchy trip name"},
        "destination": {"type": "string", "description": "City, Country"},
        "summary": {"type": "string", "description": "One or two sentences"},
        "budget": {
            "type": "number",
            "description": "Estimated total cost in USD per person",
        },
        "days": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "theme": {"type": "string"},
                    "events": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "title": {"type": "string"},
                                "location": {"type": "string"},
                                "start_time": {"type": "string", "description": "HH:MM, 24h"},
                                "end_time": {"type": "string", "description": "HH:MM, 24h"},
                                "type": {"type": "string", "enum": list(EVENT_TYPES)},
                                "cost": {"type": "number", "description": "USD per person"},
                                "notes": {"type": "string"},
                            },
                            "required": ["title", "location", "start_time", "end_time", "type"],
                        },
                    },
                },
                "required": ["events"],
            },
        },
    },
    "required": ["title", "destination", "days"],
}


class TripBuilderError(Exception):
    """A problem worth showing to the user, with an HTTP status."""

    def __init__(self, message, status=400):
        super().__init__(message)
        self.message = message
        self.status = status


def build_prompt(request_text, start_date):
    return f"""You are Mio, the trip planner inside the Made It Out travel app.
Draft a complete, realistic itinerary for this request:

"{request_text}"

Rules:
- The trip starts on {start_date.isoformat()}. If the request gives no length, plan 3 days. Never plan more than {MAX_DAYS} days.
- Return one entry in "days" per day of the trip, in order.
- Give each day a short theme and 3 to 6 events with realistic 24h start and end times that don't overlap.
- Use real, specific places (neighborhoods, restaurants, landmarks) in "location".
- Pick each event's type from: {", ".join(EVENT_TYPES)}. Include where to stay as a lodging event on day 1.
- Estimate "cost" in USD per person, matching the budget level in the request (default: mid-range). Use 0 for free things.
- Set "budget" to the estimated total in USD per person, not counting flights.
- Keep "notes" to one practical tip, or leave it empty.
- Do not include flights unless the request asks for them.
"""


def call_gemini(prompt, api_key, api_url=None, timeout=45):
    """Ask Gemini for a JSON trip draft and return the raw text it produced."""
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseJsonSchema": TRIP_DRAFT_SCHEMA,
            "temperature": 0.7,
        },
    }
    try:
        response = requests.post(
            api_url or os.getenv("GEMINI_API_URL", DEFAULT_GEMINI_API_URL),
            params={"key": api_key},
            json=payload,
            timeout=timeout,
        )
    except requests.RequestException as e:
        raise TripBuilderError("Couldn't reach the AI service. Try again.", 502) from e

    if not response.ok:
        raise TripBuilderError("The AI service is busy right now. Try again in a moment.", 502)

    try:
        body = response.json()
        return body["candidates"][0]["content"]["parts"][0]["text"]
    except (ValueError, KeyError, IndexError, TypeError) as e:
        raise TripBuilderError("The AI didn't return a plan. Try rephrasing your request.", 502) from e


def parse_model_json(text):
    """Parse the model's JSON, tolerating a ```json fence around it."""
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", (text or "").strip())
    try:
        data = json.loads(cleaned)
    except ValueError as e:
        raise TripBuilderError("The AI returned a plan we couldn't read. Try again.", 502) from e
    if not isinstance(data, dict):
        raise TripBuilderError("The AI returned a plan we couldn't read. Try again.", 502)
    return data


def _text(value, limit=MAX_TEXT):
    if value is None:
        return ""
    return str(value).strip()[:limit]


def _number(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number or number < 0:  # NaN or negative
        return None
    return round(number, 2)


def _minutes(value):
    match = _TIME_RE.match(str(value or "").strip())
    if not match:
        return None
    return int(match.group(1)) * 60 + int(match.group(2))


def _hhmm(minutes):
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def parse_start_date(value, today=None):
    today = today or date.today()
    if not value:
        return today + timedelta(days=14)
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError as e:
        raise TripBuilderError("Start date must look like YYYY-MM-DD.") from e


def _normalize_event(raw):
    if not isinstance(raw, dict):
        return None
    title = _text(raw.get("title"))
    start = _minutes(raw.get("start_time"))
    if not title or start is None:
        return None
    end = _minutes(raw.get("end_time"))
    if end is None or end <= start:
        end = min(start + 60, 23 * 60 + 59)
    event_type = raw.get("type") if raw.get("type") in EVENT_TYPES else "activity"
    return {
        "title": title,
        "location": _text(raw.get("location")),
        "start_time": _hhmm(start),
        "end_time": _hhmm(end),
        "type": event_type,
        "cost": _number(raw.get("cost")),
        "notes": _text(raw.get("notes"), MAX_NOTES),
    }


def normalize_draft(raw, start_date):
    """Validate and clean a trip draft. Dates are always recomputed from start_date."""
    if not isinstance(raw, dict):
        raise TripBuilderError("Trip draft is missing.")

    title = _text(raw.get("title"), 100)
    destination = _text(raw.get("destination"), 100)
    if not title or not destination:
        raise TripBuilderError("The trip needs a name and a destination.")

    raw_days = raw.get("days")
    if not isinstance(raw_days, list) or not raw_days:
        raise TripBuilderError("The trip needs at least one day.")

    days = []
    for index, raw_day in enumerate(raw_days[:MAX_DAYS]):
        raw_day = raw_day if isinstance(raw_day, dict) else {}
        raw_events = raw_day.get("events") if isinstance(raw_day.get("events"), list) else []
        events = [e for e in (_normalize_event(r) for r in raw_events) if e]
        events.sort(key=lambda e: e["start_time"])
        days.append(
            {
                "date": (start_date + timedelta(days=index)).isoformat(),
                "theme": _text(raw_day.get("theme"), 100),
                "events": events[:MAX_EVENTS_PER_DAY],
            }
        )

    budget = _number(raw.get("budget"))
    if budget is None:
        costs = [e["cost"] for d in days for e in d["events"] if e["cost"]]
        budget = round(sum(costs), 2) if costs else None

    return {
        "title": title,
        "destination": destination,
        "summary": _text(raw.get("summary"), MAX_NOTES),
        "budget": budget,
        "start_date": days[0]["date"],
        "end_date": days[-1]["date"],
        "days": days,
    }


def generate_draft(request_text, start_date, api_key, api_url=None):
    request_text = _text(request_text, MAX_PROMPT_CHARS + 1)
    if len(request_text) < 3:
        raise TripBuilderError("Tell Mio where you want to go, like \"4 days in Lisbon, mid budget\".")
    if len(request_text) > MAX_PROMPT_CHARS:
        raise TripBuilderError(f"Keep your request under {MAX_PROMPT_CHARS} characters.")
    text = call_gemini(build_prompt(request_text, start_date), api_key, api_url)
    return normalize_draft(parse_model_json(text), start_date)


def check_and_count_usage(db, user, now=None):
    """Enforce the per-account daily cap. Raises TripBuilderError(429) when used up."""
    now = now or datetime.utcnow()
    day = now.date().isoformat()
    limit = DEMO_DAILY_LIMIT if user.get("role") == "demo" else DAILY_LIMIT
    key = {"user_id": user["_id"], "day": day}
    record = db.ai_usage.find_one(key) or {}
    if record.get("count", 0) >= limit:
        raise TripBuilderError(
            f"You've used all {limit} AI drafts for today. Try again tomorrow.", 429
        )
    db.ai_usage.update_one(key, {"$inc": {"count": 1}, "$set": {"updated_at": now}}, upsert=True)
    return limit - record.get("count", 0) - 1


def save_draft(db, user_id, draft):
    """Insert a normalized draft as a trip owned by user_id, plus its events."""
    from .models.event import Event
    from .models.trip import Trip

    description = draft["summary"] or f"Planned with Mio: {draft['destination']}."
    trip = Trip(
        title=draft["title"],
        created_by=user_id,
        arrival=draft["start_date"],
        departure=draft["end_date"],
        destination=draft["destination"],
        description=description,
        budget=draft["budget"],
    )
    trip_doc = trip.to_dict()
    trip_doc["source"] = "ai"
    db.trips.insert_one(trip_doc)

    event_docs = []
    for day in draft["days"]:
        for item in day["events"]:
            event_docs.append(
                Event(
                    trip_id=trip._id,
                    title=item["title"],
                    location=item["location"],
                    start_time=f"{day['date']}T{item['start_time']}:00",
                    end_time=f"{day['date']}T{item['end_time']}:00",
                    created_by=user_id,
                    type=item["type"],
                    notes=item["notes"],
                    cost=item["cost"],
                ).to_dict()
            )
    if event_docs:
        db.events.insert_many(event_docs)
    return trip_doc, len(event_docs)
