"""Guest demo accounts.

Each visitor who clicks "Try the demo" gets their own short-lived account,
pre-filled with sample trips, travel companions and itinerary events. Giving
every visitor a private copy means nobody can wreck the demo for the next
person, and expired demo data is swept away whenever a new demo starts.
"""

import secrets
from datetime import datetime, timedelta

from bson import ObjectId

DEMO_ROLE = "demo"
DEMO_TTL = timedelta(hours=24)
DEMO_EMAIL_DOMAIN = "demo.madeitout.app"

_COMPANIONS = ["Jordan", "Priya", "Marcus"]

# Each trip: offsets in days from today, then events as
# (day offset within trip, "HH:MM", duration hours, type, title, location, cost).
_TRIPS = [
    {
        "title": "Lisbon Long Weekend",
        "destination": "Lisbon, Portugal",
        "description": "Pastéis, tram 28 and sunset at Miradouro da Senhora do Monte.",
        "start": -1,
        "nights": 3,
        "budget": 1800,
        "companions": [0, 1],
        "chat": [
            (1, "Landed! Grabbing a cab to Alfama now."),
            (0, "Taberna da Rua das Flores has a table at 8, I put us down."),
            (2, "Fado on Saturday? There's a small place in Mouraria."),
            (0, "Yes please. Also Sintra on day 3, trains leave Rossio every 20 min."),
        ],
        "events": [
            (0, "10:30", 3, "flight", "Fly JFK to LIS", "Humberto Delgado Airport", 420),
            (0, "15:00", 1, "lodging", "Check in at Alfama guesthouse", "Alfama", 540),
            (0, "20:00", 2, "food", "Dinner at Taberna da Rua das Flores", "Chiado", 85),
            (1, "09:30", 2, "activity", "Ride Tram 28 across the old town", "Martim Moniz", 9),
            (1, "13:00", 1, "food", "Pastéis de nata at Manteigaria", "Bairro Alto", 12),
            (1, "16:00", 3, "activity", "Belém Tower and Jerónimos Monastery", "Belém", 30),
            (2, "10:00", 6, "transport", "Day trip to Sintra by train", "Rossio Station", 24),
            (2, "19:30", 2, "activity", "Fado night", "Mouraria", 40),
            (3, "11:00", 3, "flight", "Fly home", "Humberto Delgado Airport", 0),
        ],
        # Group ideas: (who suggested, title, location, type, cost per person,
        # who voted up, who voted down, itinerary event it became or None).
        # People are indexes into [guest, *trip companions].
        "ideas": [
            (2, "Fado night in Mouraria", "Mouraria", "activity", 40, [2, 0, 1], [], "Fado night"),
            (2, "Sunset at Miradouro da Senhora do Monte", "Miradouro da Senhora do Monte",
             "activity", None, [2, 1, 0], [], None),
            (1, "Lunch at Time Out Market", "Time Out Market", "food", 25, [1, 2], [], None),
            (0, "Browse LX Factory", "LX Factory", "activity", None, [0, 2], [1], None),
            (1, "Beach afternoon in Cascais", "Cascais", "activity", 8, [1], [2], None),
        ],
        # Shared costs: (who paid, description, category, amount, split among
        # (None = everyone), day of the trip).
        "expenses": [
            (0, "Alfama guesthouse, 3 nights", "lodging", 540, None, 0),
            (0, "Taxi from the airport", "transport", 28.50, None, 0),
            (1, "Dinner at Taberna da Rua das Flores", "food", 96.40, None, 0),
            (1, "Pastéis de nata run", "food", 12, [1, 2], 1),
            (2, "Sintra train tickets", "transport", 16.20, None, 2),
        ],
        # Payments already made back: (from, to, amount).
        "settlements": [(2, 0, 100)],
    },
    {
        "title": "Tokyo Spring Break",
        "destination": "Tokyo, Japan",
        "description": "Cherry blossoms, ramen and a day in Hakone.",
        "start": 21,
        "nights": 6,
        "budget": 5200,
        "companions": [0, 1, 2],
        "chat": [
            (3, "Cherry blossom forecast says peak is right when we land 🌸"),
            (0, "Booked the Shinjuku hotel, 3 rooms."),
            (1, "Can we do teamLab Planets? Tickets sell out."),
            (0, "Added it to day 3. Who's in for Hakone?"),
        ],
        "events": [
            (0, "09:00", 13, "flight", "Fly LAX to HND", "Haneda Airport", 980),
            (0, "18:00", 1, "lodging", "Check in at Shinjuku hotel", "Shinjuku", 1260),
            (1, "08:00", 3, "activity", "Tsukiji outer market breakfast", "Tsukiji", 35),
            (1, "13:00", 3, "activity", "Cherry blossoms at Shinjuku Gyoen", "Shinjuku Gyoen", 4),
            (1, "19:00", 2, "food", "Ramen crawl", "Shibuya", 40),
            (2, "10:00", 4, "activity", "teamLab Planets", "Toyosu", 32),
            (3, "07:30", 10, "transport", "Day trip to Hakone", "Shinjuku Station", 60),
            (5, "18:00", 3, "food", "Izakaya farewell dinner", "Golden Gai", 70),
            (6, "11:00", 11, "flight", "Fly home", "Haneda Airport", 0),
        ],
        "ideas": [
            (2, "teamLab Planets", "Toyosu", "activity", 32, [2, 0, 1, 3], [], "teamLab Planets"),
            (3, "Karaoke night in Shibuya", "Shibuya", "activity", 20, [3, 1, 2], [], None),
            (1, "Morning sumo practice", "Ryōgoku", "activity", 0, [1, 0], [], None),
            (0, "Ghibli Museum", "Ghibli Museum", "activity", 10, [0, 2], [3], None),
            (3, "Yakitori in Omoide Yokocho", "Omoide Yokocho", "food", 30, [3], [], None),
            (1, "Day trip to Nikko", "Nikko", "transport", 45, [1], [0, 2], None),
        ],
        "expenses": [
            (0, "Shinjuku hotel deposit", "lodging", 630, None, 0),
            (2, "teamLab Planets tickets", "activity", 128, None, 2),
        ],
        "settlements": [],
    },
    {
        "title": "Mexico City Food Tour",
        "destination": "Mexico City, Mexico",
        "description": "Tacos al pastor, mezcal and the pyramids.",
        "start": -45,
        "nights": 4,
        "budget": 1500,
        "companions": [2],
        "chat": [
            (3, "Best tacos of my life. Already planning the next trip."),
        ],
        "events": [
            (0, "12:00", 5, "flight", "Fly ORD to MEX", "Benito Juárez Airport", 310),
            (0, "19:00", 2, "food", "Tacos at El Califa de León", "San Rafael", 18),
            (1, "06:00", 8, "activity", "Teotihuacán pyramids at sunrise", "Teotihuacán", 95),
            (2, "11:00", 3, "activity", "Frida Kahlo Museum", "Coyoacán", 16),
            (3, "20:00", 3, "food", "Mezcal tasting in Roma Norte", "Roma Norte", 45),
        ],
        "ideas": [],
        "expenses": [
            (1, "Condesa apartment, 4 nights", "lodging", 480, None, 0),
            (0, "Teotihuacán tour", "activity", 190, None, 1),
            (0, "Tacos and mezcal", "food", 64, None, 3),
        ],
        # All square: Marcus paid back what he owed.
        "settlements": [(0, 1, 113)],
    },
]


# Known coordinates for the demo's places, so the map renders instantly for
# every visitor without calling the geocoder. (lat, lng)
_PLACES = {
    "Lisbon, Portugal": (38.7223, -9.1393),
    "Humberto Delgado Airport": (38.7742, -9.1342),
    "Alfama": (38.7114, -9.1300),
    "Chiado": (38.7106, -9.1426),
    "Martim Moniz": (38.7168, -9.1360),
    "Bairro Alto": (38.7127, -9.1449),
    "Belém": (38.6916, -9.2160),
    "Rossio Station": (38.7144, -9.1409),
    "Mouraria": (38.7155, -9.1355),
    "Tokyo, Japan": (35.6762, 139.6503),
    "Haneda Airport": (35.5494, 139.7798),
    "Shinjuku": (35.6938, 139.7034),
    "Tsukiji": (35.6655, 139.7707),
    "Shinjuku Gyoen": (35.6852, 139.7101),
    "Shibuya": (35.6580, 139.7016),
    "Toyosu": (35.6491, 139.7898),
    "Shinjuku Station": (35.6896, 139.7006),
    "Golden Gai": (35.6940, 139.7046),
    "Mexico City, Mexico": (19.4326, -99.1332),
    "Benito Juárez Airport": (19.4361, -99.0719),
    "San Rafael": (19.4387, -99.1600),
    "Teotihuacán": (19.6925, -98.8438),
    "Coyoacán": (19.3551, -99.1625),
    "Roma Norte": (19.4194, -99.1617),
    # Places from the group's ideas, so promoted ideas land on the map too.
    "Miradouro da Senhora do Monte": (38.7192, -9.1328),
    "Time Out Market": (38.7069, -9.1459),
    "LX Factory": (38.7037, -9.1784),
    "Cascais": (38.6979, -9.4215),
    "Ryōgoku": (35.6967, 139.7930),
    "Ghibli Museum": (35.6962, 139.5704),
    "Omoide Yokocho": (35.6930, 139.6995),
    "Nikko": (36.7199, 139.6982),
}


def _coords(place):
    lat, lng = _PLACES[place]
    return {"lat": lat, "lng": lng}


def cleanup_expired_demos(db, now=None):
    """Delete demo users whose time is up, along with their trips and events."""
    now = now or datetime.utcnow()
    expired_ids = [
        u["_id"]
        for u in db.users.find(
            {"role": DEMO_ROLE, "demo_expires_at": {"$lt": now}}, {"_id": 1}
        )
    ]
    if not expired_ids:
        return 0
    trip_ids = [
        t["_id"]
        for t in db.trips.find({"created_by": {"$in": expired_ids}}, {"_id": 1})
    ]
    if trip_ids:
        db.events.delete_many({"trip_id": {"$in": trip_ids}})
        db.trip_chats.delete_many({"tripId": {"$in": trip_ids}})
        db.proposals.delete_many({"trip_id": {"$in": trip_ids}})
        db.expenses.delete_many({"trip_id": {"$in": trip_ids}})
        db.trips.delete_many({"_id": {"$in": trip_ids}})
    db.users.delete_many({"_id": {"$in": expired_ids}})
    return len(expired_ids)


def _demo_user(username, tag, password_hash, now):
    return {
        "_id": ObjectId(),
        "username": username,
        "email": f"{username.lower()}.{tag}@{DEMO_EMAIL_DOMAIN}",
        "password": password_hash,
        "role": DEMO_ROLE,
        "profile_picture_url": None,
        "bio": None,
        "last_login": now,
        "pending_invitations": [],
        "created_at": now,
        "demo_expires_at": now + DEMO_TTL,
    }


def _seed_group_planning(db, spec, trip_id, people, events, start, now):
    """Activity ideas with votes, and shared expenses, for one demo trip."""
    event_ids = {e["title"]: e["_id"] for e in events}
    ids = [p["_id"] for p in people]
    proposals = []
    for i, (who, title, place, kind, cost, up, down, became) in enumerate(spec["ideas"]):
        proposals.append(
            {
                "_id": ObjectId(),
                "trip_id": trip_id,
                "title": title,
                "notes": "",
                "location": place,
                "type": kind,
                "cost": cost,
                "created_by": ids[who],
                "up": [ids[v] for v in up],
                "down": [ids[v] for v in down],
                "status": "added" if became else "open",
                "event_id": event_ids.get(became),
                **_coords(place),
                "created_at": now - timedelta(hours=30 - i),
            }
        )
    if proposals:
        db.proposals.insert_many(proposals)

    expenses = []
    for i, (who, description, category, amount, split, day) in enumerate(spec["expenses"]):
        expenses.append(
            {
                "_id": ObjectId(),
                "trip_id": trip_id,
                "kind": "expense",
                "description": description,
                "category": category,
                "amount_cents": round(amount * 100),
                "paid_by": ids[who],
                "split_among": [ids[s] for s in split] if split else list(ids),
                "date": (start + timedelta(days=day)).isoformat(),
                "created_by": ids[who],
                "created_at": now - timedelta(hours=20 - i),
            }
        )
    for i, (payer, payee, amount) in enumerate(spec["settlements"]):
        expenses.append(
            {
                "_id": ObjectId(),
                "trip_id": trip_id,
                "kind": "settlement",
                "description": f"{people[payer]['username']} paid {people[payee]['username']}",
                "category": "other",
                "amount_cents": round(amount * 100),
                "paid_by": ids[payer],
                "split_among": [ids[payee]],
                "date": now.date().isoformat(),
                "created_by": ids[payer],
                "created_at": now - timedelta(hours=2 - i),
            }
        )
    if expenses:
        db.expenses.insert_many(expenses)


def create_demo_account(db, password_hash, now=None):
    """Create a fresh demo user with sample trips. Returns the user document.

    password_hash should be the hash of a random, never-shown password: demo
    users only ever sign in through the demo endpoint.
    """
    now = now or datetime.utcnow()
    tag = secrets.token_hex(3)
    today = now.date()

    guest = _demo_user("Guest", tag, password_hash, now)
    guest["bio"] = "Exploring Made It Out with sample trips."
    companions = [_demo_user(name, tag, password_hash, now) for name in _COMPANIONS]
    db.users.insert_many([guest, *companions])

    for spec in _TRIPS:
        start = today + timedelta(days=spec["start"])
        end = start + timedelta(days=spec["nights"])
        trip_id = ObjectId()
        db.trips.insert_one(
            {
                "_id": trip_id,
                "title": spec["title"],
                "created_by": guest["_id"],
                "arrival": start.isoformat(),
                "departure": end.isoformat(),
                "destination": spec["destination"],
                "description": spec["description"],
                "members": [guest["_id"]]
                + [companions[i]["_id"] for i in spec["companions"]],
                "member_emails": [],
                "is_public": False,
                "cover_image_url": "",
                "budget": spec["budget"],
                **_coords(spec["destination"]),
                "created_at": now,
            }
        )
        events = []
        for day, hhmm, hours, kind, title, location, cost in spec["events"]:
            hour, minute = (int(x) for x in hhmm.split(":"))
            starts = datetime.combine(
                start + timedelta(days=day), datetime.min.time()
            ).replace(hour=hour, minute=minute)
            ends = starts + timedelta(hours=hours)
            events.append(
                {
                    "_id": ObjectId(),
                    "trip_id": trip_id,
                    "title": title,
                    "location": location,
                    "start_time": starts.isoformat(),
                    "end_time": ends.isoformat(),
                    "created_by": guest["_id"],
                    "type": kind,
                    "notes": "",
                    "participants": [],
                    "cost": cost,
                    "status": "confirmed" if spec["start"] < 0 else "planned",
                    **_coords(location),
                    "created_at": now,
                }
            )
        db.events.insert_many(events)

        # Speaker 0 is the guest, 1+ are the trip's companions.
        people = [guest] + [companions[i] for i in spec["companions"]]
        _seed_group_planning(db, spec, trip_id, people, events, start, now)

        # Chat history, in the same speaker order.
        speakers = people
        chat_start = now - timedelta(hours=len(spec["chat"]) * 3)
        db.trip_chats.insert_many(
            [
                {
                    "_id": ObjectId(),
                    "tripId": trip_id,
                    "senderId": speakers[min(who, len(speakers) - 1)]["_id"],
                    "senderUsername": speakers[min(who, len(speakers) - 1)]["username"],
                    "text": text,
                    "timestamp": chat_start + timedelta(hours=3 * i),
                }
                for i, (who, text) in enumerate(spec["chat"])
            ]
        )

    return guest
