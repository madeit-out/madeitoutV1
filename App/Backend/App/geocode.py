"""Place lookups for the trip map.

Turns free-text places ("Alfama", "Haneda Airport") into coordinates using
OpenStreetMap's Nominatim service, which needs no API key. Nominatim's usage
policy asks for at most one request a second, an identifying User-Agent and
caching, so every answer (including "not found") is stored in the
``geocode_cache`` collection and requests are spaced out across threads.
"""

import os
import threading
import time
from datetime import datetime

import requests

NOMINATIM_URL = os.getenv(
    "NOMINATIM_URL", "https://nominatim.openstreetmap.org/search"
)
USER_AGENT = "MadeItOut-trip-planner/1.0 (+https://github.com/madeit-out/madeitoutV1)"
MIN_INTERVAL = 1.0  # seconds between requests, per Nominatim's policy
TIMEOUT = 6

_lock = threading.Lock()
_last_request = 0.0


def normalize(query):
    return " ".join((query or "").lower().split())


def _fetch(query):
    """Ask Nominatim for one place. Returns (lat, lng) or None."""
    global _last_request
    with _lock:
        wait = MIN_INTERVAL - (time.monotonic() - _last_request)
        if wait > 0:
            time.sleep(wait)
        try:
            res = requests.get(
                NOMINATIM_URL,
                params={"q": query, "format": "jsonv2", "limit": 1},
                headers={"User-Agent": USER_AGENT, "Accept-Language": "en"},
                timeout=TIMEOUT,
            )
        finally:
            _last_request = time.monotonic()
    res.raise_for_status()
    results = res.json()
    if not results:
        return None
    return float(results[0]["lat"]), float(results[0]["lon"])


def geocode(db, query):
    """Return (lat, lng) for a place, or None if it can't be found.

    Raises GeocodeUnavailable when the lookup service fails, so callers can
    tell "doesn't exist" (cached) from "try again later" (not cached).
    """
    key = normalize(query)
    if not key:
        return None
    cached = db.geocode_cache.find_one({"_id": key})
    if cached:
        return (cached["lat"], cached["lng"]) if cached.get("found") else None
    try:
        point = _fetch(query)
    except (requests.RequestException, ValueError, KeyError) as exc:
        raise GeocodeUnavailable(str(exc)) from exc
    doc = {"_id": key, "found": point is not None, "created_at": datetime.utcnow()}
    if point:
        doc["lat"], doc["lng"] = point
    db.geocode_cache.replace_one({"_id": key}, doc, upsert=True)
    return point


class GeocodeUnavailable(Exception):
    """The geocoding service could not be reached or answered badly."""


def is_cached(db, query):
    return db.geocode_cache.find_one({"_id": normalize(query)}, {"_id": 1}) is not None


def place_query(location, destination):
    """Search text for an event's place, scoped to the trip's destination so
    "Chiado" finds Lisbon's Chiado rather than some other one."""
    location = (location or "").strip()
    destination = (destination or "").strip()
    if not location:
        return ""
    if destination and normalize(destination) not in normalize(location):
        return f"{location}, {destination}"
    return location
