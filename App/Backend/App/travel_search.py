"""Flight and hotel search.

Flights come from Duffel (https://duffel.com) and hotels from LiteAPI by
Nuitée (https://liteapi.travel). Both keys live only on the server:

    DUFFEL_ACCESS_TOKEN   a duffel_test_... token is all this app needs
    LITEAPI_API_KEY       the sandbox key from the LiteAPI dashboard

When a key is missing, search falls back to generated demo results that are
clearly labelled as such, so the guest demo and local development work with
no accounts at all. Every response says which source it came from.

Provider responses are reduced to a small, stable shape here, so the
frontend never depends on a provider's raw format. Nothing is ever booked:
a result can only be saved into a trip's itinerary as events.
"""

import hashlib
import os
import re
from datetime import date, datetime, timedelta

import requests

DUFFEL_URL = os.getenv("DUFFEL_API_URL", "https://api.duffel.com")
DUFFEL_VERSION = "v2"
LITEAPI_URL = os.getenv("LITEAPI_API_URL", "https://api.liteapi.travel/v3.0")

MAX_RESULTS = 12
MAX_ADULTS = 9
MAX_NIGHTS = 30
MAX_DAYS_AHEAD = 360
CABINS = ("economy", "premium_economy", "business", "first")
TIMEOUT = 25

_IATA_RE = re.compile(r"^[A-Z]{3}$")
_DURATION_RE = re.compile(r"^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?")


class TravelSearchError(Exception):
    """A problem worth showing to the user, with an HTTP status."""

    def __init__(self, message, status=400):
        super().__init__(message)
        self.message = message
        self.status = status


# ---------------------------------------------------------------- validation


def _parse_day(value, field, today):
    try:
        day = date.fromisoformat(str(value or "")[:10])
    except ValueError:
        raise TravelSearchError(f"Pick a valid {field}.") from None
    if day < today:
        raise TravelSearchError(f"The {field} can't be in the past.")
    if day > today + timedelta(days=MAX_DAYS_AHEAD):
        raise TravelSearchError(f"The {field} must be within the next {MAX_DAYS_AHEAD} days.")
    return day


def _adults(value, maximum=MAX_ADULTS):
    try:
        adults = int(value if value not in (None, "") else 1)
    except (TypeError, ValueError):
        raise TravelSearchError("Travelers must be a number.") from None
    if not 1 <= adults <= maximum:
        raise TravelSearchError(f"Choose between 1 and {maximum} travelers.")
    return adults


def parse_flight_query(args, today=None):
    """Validate a flight search. Returns a clean dict or raises TravelSearchError."""
    today = today or date.today()
    origin = str(args.get("origin") or "").strip().upper()
    destination = str(args.get("destination") or "").strip().upper()
    if not _IATA_RE.match(origin) or not _IATA_RE.match(destination):
        raise TravelSearchError("Use 3-letter airport codes, like LIS or JFK.")
    if origin == destination:
        raise TravelSearchError("Origin and destination must be different airports.")
    departure = _parse_day(args.get("departure_date"), "departure date", today)
    return_date = None
    if args.get("return_date"):
        return_date = _parse_day(args.get("return_date"), "return date", today)
        if return_date < departure:
            raise TravelSearchError("The return date must be on or after the departure date.")
    cabin = str(args.get("cabin_class") or "economy").lower()
    if cabin not in CABINS:
        raise TravelSearchError("Pick a valid cabin class.")
    return {
        "origin": origin,
        "destination": destination,
        "departure_date": departure,
        "return_date": return_date,
        "adults": _adults(args.get("adults")),
        "cabin_class": cabin,
    }


def parse_hotel_query(args, today=None):
    """Validate a hotel search. Returns a clean dict or raises TravelSearchError."""
    today = today or date.today()
    destination = " ".join(str(args.get("destination") or "").split())
    if not 2 <= len(destination) <= 120:
        raise TravelSearchError("Enter a city to search, like Lisbon, Portugal.")
    checkin = _parse_day(args.get("checkin"), "check-in date", today)
    checkout = _parse_day(args.get("checkout"), "check-out date", today)
    nights = (checkout - checkin).days
    if nights < 1:
        raise TravelSearchError("Check-out must be after check-in.")
    if nights > MAX_NIGHTS:
        raise TravelSearchError(f"Search up to {MAX_NIGHTS} nights at a time.")
    return {
        "destination": destination,
        "checkin": checkin,
        "checkout": checkout,
        "nights": nights,
        "adults": _adults(args.get("adults", 2), maximum=8),
    }


# -------------------------------------------------------------------- flights


def _minutes_from_duration(value):
    """ISO 8601 durations such as PT7H35M or P1DT2H -> minutes."""
    match = _DURATION_RE.match(value or "")
    if not match or not any(match.groups()):
        return None
    days, hours, minutes = (int(g or 0) for g in match.groups())
    return days * 1440 + hours * 60 + minutes


def _minutes_between(start, end):
    try:
        delta = datetime.fromisoformat(end[:19]) - datetime.fromisoformat(start[:19])
    except (TypeError, ValueError):
        return None
    return int(delta.total_seconds() // 60)


def _place(raw):
    raw = raw or {}
    return {
        "code": raw.get("iata_code") or "",
        "name": raw.get("name") or "",
        "city": raw.get("city_name") or (raw.get("city") or {}).get("name") or "",
    }


def normalize_duffel_offer(offer):
    """Reduce a Duffel offer to the fields the app shows."""
    slices = []
    for raw in offer.get("slices") or []:
        segments = raw.get("segments") or []
        if not segments:
            continue
        first, last = segments[0], segments[-1]
        departing_at = (first.get("departing_at") or "")[:19]
        arriving_at = (last.get("arriving_at") or "")[:19]
        slices.append(
            {
                "origin": _place(raw.get("origin") or first.get("origin")),
                "destination": _place(raw.get("destination") or last.get("destination")),
                "departing_at": departing_at,
                "arriving_at": arriving_at,
                "duration_minutes": _minutes_from_duration(raw.get("duration"))
                or _minutes_between(departing_at, arriving_at),
                "stops": len(segments) - 1,
                "flight_numbers": [
                    f"{(s.get('marketing_carrier') or {}).get('iata_code', '')}"
                    f"{s.get('marketing_carrier_flight_number', '')}".strip()
                    for s in segments
                ],
            }
        )
    owner = offer.get("owner") or {}
    try:
        amount = round(float(offer.get("total_amount")), 2)
    except (TypeError, ValueError):
        amount = None
    return {
        "id": offer.get("id"),
        "airline": owner.get("name") or "Unknown airline",
        "airline_code": owner.get("iata_code") or "",
        "logo_url": owner.get("logo_symbol_url") or "",
        "price": {"amount": amount, "currency": offer.get("total_currency") or "USD"},
        "slices": slices,
    }


def search_duffel(query, token):
    slices = [
        {
            "origin": query["origin"],
            "destination": query["destination"],
            "departure_date": query["departure_date"].isoformat(),
        }
    ]
    if query["return_date"]:
        slices.append(
            {
                "origin": query["destination"],
                "destination": query["origin"],
                "departure_date": query["return_date"].isoformat(),
            }
        )
    body = {
        "data": {
            "slices": slices,
            "passengers": [{"type": "adult"} for _ in range(query["adults"])],
            "cabin_class": query["cabin_class"],
        }
    }
    try:
        res = requests.post(
            f"{DUFFEL_URL}/air/offer_requests",
            params={"return_offers": "true", "supplier_timeout": 15000},
            json=body,
            headers={
                "Authorization": f"Bearer {token}",
                "Duffel-Version": DUFFEL_VERSION,
                "Accept": "application/json",
                "Content-Type": "application/json",
            },
            timeout=TIMEOUT,
        )
    except requests.RequestException as exc:
        raise TravelSearchError("Couldn't reach the flight search service. Try again.", 502) from exc
    if res.status_code == 422:
        raise TravelSearchError("The flight provider didn't accept that search. Check the airport codes.", 400)
    if not res.ok:
        raise TravelSearchError("Flight search is busy right now. Try again in a moment.", 502)
    try:
        offers = res.json()["data"].get("offers") or []
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise TravelSearchError("The flight provider sent a reply we couldn't read.", 502) from exc
    results = [normalize_duffel_offer(o) for o in offers]
    results = [r for r in results if r["slices"] and r["price"]["amount"] is not None]
    results.sort(key=lambda r: r["price"]["amount"])
    return results[:MAX_RESULTS]


# --------------------------------------------------------------------- hotels


def _first_amount(*candidates):
    """First usable {amount, currency} among LiteAPI's price shapes."""
    for value in candidates:
        if isinstance(value, list):
            value = value[0] if value else None
        if isinstance(value, dict) and value.get("amount") is not None:
            try:
                return round(float(value["amount"]), 2), value.get("currency") or "USD"
            except (TypeError, ValueError):
                continue
    return None, None


def normalize_liteapi_rates(body, query):
    """Join LiteAPI's rates (data[]) with its hotel details (hotels[])."""
    details = {}
    for hotel in body.get("hotels") or []:
        if isinstance(hotel, dict) and hotel.get("id"):
            details[hotel["id"]] = hotel
    results = []
    for item in body.get("data") or []:
        if not isinstance(item, dict):
            continue
        hotel_id = item.get("hotelId")
        info = details.get(hotel_id) or item.get("hotel") or {}
        best = None
        for room in item.get("roomTypes") or []:
            rate = (room.get("rates") or [{}])[0]
            amount, currency = _first_amount(
                room.get("offerRetailRate"),
                (rate.get("retailRate") or {}).get("total"),
            )
            if amount is not None and (best is None or amount < best[0]):
                best = (amount, currency, rate.get("name") or room.get("name") or "")
        if best is None:
            continue
        try:
            rating = round(float(info.get("rating")), 1) if info.get("rating") is not None else None
        except (TypeError, ValueError):
            rating = None
        results.append(
            {
                "id": hotel_id,
                "name": info.get("name") or "Hotel",
                "address": info.get("address") or "",
                "rating": rating,
                "stars": info.get("stars"),
                "photo_url": info.get("main_photo") or info.get("thumbnail") or "",
                "room": best[2],
                "price": {"amount": best[0], "currency": best[1]},
                "nights": query["nights"],
            }
        )
    results.sort(key=lambda r: r["price"]["amount"])
    return results[:MAX_RESULTS]


def search_liteapi(query, api_key, point):
    lat, lng = point
    body = {
        "checkin": query["checkin"].isoformat(),
        "checkout": query["checkout"].isoformat(),
        "currency": "USD",
        "guestNationality": "US",
        "occupancies": [{"adults": query["adults"]}],
        "latitude": lat,
        "longitude": lng,
        "radius": 8000,
        "limit": 30,
        "maxRatesPerHotel": 1,
        "includeHotelData": True,
        "timeout": 10,
    }
    try:
        res = requests.post(
            f"{LITEAPI_URL}/hotels/rates",
            json=body,
            headers={"X-API-Key": api_key, "Accept": "application/json"},
            timeout=TIMEOUT,
        )
    except requests.RequestException as exc:
        raise TravelSearchError("Couldn't reach the hotel search service. Try again.", 502) from exc
    if not res.ok:
        raise TravelSearchError("Hotel search is busy right now. Try again in a moment.", 502)
    try:
        payload = res.json()
    except ValueError as exc:
        raise TravelSearchError("The hotel provider sent a reply we couldn't read.", 502) from exc
    return normalize_liteapi_rates(payload if isinstance(payload, dict) else {}, query)


# ------------------------------------------------------------------ demo data

# Fictional airlines, so demo fares can never be mistaken for real ones.
DEMO_AIRLINES = [
    ("Skylark Airways", "SK"),
    ("Coastline Air", "CL"),
    ("Northwind", "NW"),
    ("Meridian Jet", "MJ"),
    ("Sunset Air", "SN"),
]

DEMO_HOTEL_NAMES = [
    "The Harbor House", "Casa Central", "Hotel Lumen", "The Grand Plaza",
    "Old Town Suites", "Garden Court Hotel", "The Wayfarer", "Riverside Inn",
]

CABIN_MULTIPLIER = {"economy": 1, "premium_economy": 1.6, "business": 3.2, "first": 5}


def _seed(*parts):
    return int(hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest(), 16)


def _demo_slice(origin, destination, day, seed, airline_code):
    depart_minutes = 6 * 60 + (seed % 15) * 60 + (seed // 7 % 4) * 15
    stops = (seed // 11) % 3 if (seed // 11) % 3 < 2 else 0
    duration = 90 + (seed // 13 % 9) * 45 + stops * 80
    departing = datetime.combine(day, datetime.min.time()) + timedelta(minutes=depart_minutes)
    arriving = departing + timedelta(minutes=duration)
    numbers = [f"{airline_code}{100 + (seed // (17 + i)) % 900}" for i in range(stops + 1)]
    return {
        "origin": {"code": origin, "name": "", "city": ""},
        "destination": {"code": destination, "name": "", "city": ""},
        "departing_at": departing.isoformat(timespec="seconds"),
        "arriving_at": arriving.isoformat(timespec="seconds"),
        "duration_minutes": duration,
        "stops": stops,
        "flight_numbers": numbers,
    }


def demo_flights(query):
    results = []
    for i in range(6):
        seed = _seed(query["origin"], query["destination"], query["departure_date"], i)
        name, code = DEMO_AIRLINES[seed % len(DEMO_AIRLINES)]
        slices = [_demo_slice(query["origin"], query["destination"], query["departure_date"], seed, code)]
        if query["return_date"]:
            back = _seed(seed, "return")
            slices.append(_demo_slice(query["destination"], query["origin"], query["return_date"], back, code))
        base = 89 + seed % 520
        amount = base * len(slices) * query["adults"] * CABIN_MULTIPLIER[query["cabin_class"]]
        results.append(
            {
                "id": f"demo_off_{seed % 10**12:012d}",
                "airline": name,
                "airline_code": code,
                "logo_url": "",
                "price": {"amount": round(amount, 2), "currency": "USD"},
                "slices": slices,
            }
        )
    results.sort(key=lambda r: r["price"]["amount"])
    return results


def demo_hotels(query):
    city = query["destination"].split(",")[0].strip().title()
    results = []
    for i, name in enumerate(DEMO_HOTEL_NAMES[:6]):
        seed = _seed(query["destination"].lower(), name)
        nightly = 70 + seed % 260
        results.append(
            {
                "id": f"demo_htl_{seed % 10**12:012d}",
                "name": f"{name} {city}" if i % 2 else name,
                "address": f"{10 + seed % 180} Main Street, {city}",
                "rating": round(7.2 + (seed % 26) / 10, 1),
                "stars": 3 + seed % 3,
                "photo_url": "",
                "room": ("Standard Double", "Deluxe King", "Junior Suite")[seed % 3],
                "price": {"amount": float(nightly * query["nights"]), "currency": "USD"},
                "nights": query["nights"],
            }
        )
    results.sort(key=lambda r: r["price"]["amount"])
    return results


# ------------------------------------------------------- saving into a trip

_DT_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$")


def _clean_text(value, limit=200):
    return " ".join(str(value or "").split())[:limit]


def _clean_dt(value):
    value = str(value or "")[:19]
    if not _DT_RE.match(value):
        raise TravelSearchError("That result has an invalid date. Search again.")
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        raise TravelSearchError("That result has an invalid date. Search again.") from None
    return parsed.isoformat(timespec="seconds")


def _clean_price(price):
    price = price if isinstance(price, dict) else {}
    try:
        amount = float(price.get("amount"))
    except (TypeError, ValueError):
        return None, "USD"
    if not 0 <= amount <= 1_000_000:
        return None, "USD"
    currency = _clean_text(price.get("currency"), 3).upper() or "USD"
    return round(amount, 2), currency


def _place_label(place):
    """ "Humberto Delgado Airport (LIS)", "Lisbon (LIS)" or just "LIS"."""
    place = place if isinstance(place, dict) else {}
    code = _clean_text(place.get("code"), 3).upper()
    name = _clean_text(place.get("name"), 80) or _clean_text(place.get("city"), 60)
    return f"{name} ({code})" if name and code else code or name


def flight_events(item, source):
    """Turn a flight result into one itinerary event per journey leg."""
    if not isinstance(item, dict) or not isinstance(item.get("slices"), list) or not item["slices"]:
        raise TravelSearchError("Pick a flight to add.")
    airline = _clean_text(item.get("airline"), 80) or "Flight"
    amount, currency = _clean_price(item.get("price"))
    events = []
    for index, raw in enumerate(item["slices"][:2]):
        if not isinstance(raw, dict):
            raise TravelSearchError("Pick a flight to add.")
        origin = raw.get("origin") or {}
        destination = raw.get("destination") or {}
        start, end = _clean_dt(raw.get("departing_at")), _clean_dt(raw.get("arriving_at"))
        numbers = [_clean_text(n, 8) for n in (raw.get("flight_numbers") or [])[:4] if n]
        try:
            stops = max(0, int(raw.get("stops") or 0))
        except (TypeError, ValueError):
            stops = 0
        notes = [f"{airline} {' / '.join(numbers)}".strip(), "Nonstop" if stops == 0 else f"{stops} stop{'s' if stops > 1 else ''}"]
        if index == 0 and amount is not None:
            notes.append(f"Fare {amount:,.2f} {currency} total")
        if source == "demo":
            notes.append("Demo fare, not a real flight")
        # The location is the airport at the trip's end of the leg (where you
        # land going out, where you leave from coming back), so the trip map
        # can pin it near everything else.
        events.append(
            {
                "title": f"Flight {_clean_text(origin.get('code'), 3).upper()} → {_clean_text(destination.get('code'), 3).upper()}",
                "location": _place_label(destination if index == 0 else origin),
                "start_time": start,
                "end_time": end,
                "type": "flight",
                "cost": amount if index == 0 and currency == "USD" else None,
                "notes": " · ".join(n for n in notes if n),
            }
        )
    return events


def hotel_events(item, source):
    """Turn a hotel result into check-in and check-out itinerary events."""
    if not isinstance(item, dict) or not item.get("name"):
        raise TravelSearchError("Pick a hotel to add.")
    name = _clean_text(item.get("name"), 120)
    address = _clean_text(item.get("address"), 200) or name
    try:
        checkin = date.fromisoformat(str(item.get("checkin") or "")[:10])
        checkout = date.fromisoformat(str(item.get("checkout") or "")[:10])
    except ValueError:
        raise TravelSearchError("That hotel has invalid dates. Search again.") from None
    if not 1 <= (checkout - checkin).days <= MAX_NIGHTS:
        raise TravelSearchError("That hotel has invalid dates. Search again.")
    amount, currency = _clean_price(item.get("price"))
    nights = (checkout - checkin).days
    notes = [_clean_text(item.get("room"), 80), f"{nights} night{'s' if nights > 1 else ''}"]
    if amount is not None:
        notes.append(f"{amount:,.2f} {currency} total")
    if source == "demo":
        notes.append("Demo rate, not a real hotel")
    return [
        {
            "title": f"Check in: {name}",
            "location": address,
            "start_time": f"{checkin.isoformat()}T15:00:00",
            "end_time": f"{checkin.isoformat()}T16:00:00",
            "type": "lodging",
            "cost": amount if currency == "USD" else None,
            "notes": " · ".join(n for n in notes if n),
        },
        {
            "title": f"Check out: {name}",
            "location": address,
            "start_time": f"{checkout.isoformat()}T11:00:00",
            "end_time": f"{checkout.isoformat()}T11:30:00",
            "type": "lodging",
            "cost": None,
            "notes": "",
        },
    ]
