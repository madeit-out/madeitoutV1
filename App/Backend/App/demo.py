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
    },
]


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
                    "created_at": now,
                }
            )
        db.events.insert_many(events)

        # Chat history: speaker 0 is the guest, 1+ are the trip's companions.
        speakers = [guest] + [companions[i] for i in spec["companions"]]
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
