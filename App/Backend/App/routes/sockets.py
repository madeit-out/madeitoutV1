from bson import ObjectId, errors
from flask import current_app, request
from flask_jwt_extended import decode_token
from flask_socketio import Namespace, join_room

from .. import socketio
from ..models.trip_chat import MAX_MESSAGE_LENGTH, TripChatMessage

HISTORY_LIMIT = 100
NAMESPACE = "/chat"


def updates_room(trip_id):
    """Room for a trip's live update pings (separate from its chat room)."""
    return f"trip-updates:{trip_id}"


def notify_trip(trip_id, kind):
    """Tell open pages of a trip that its proposals, expenses or events changed.

    Clients refetch on this ping, so the payload stays tiny and never leaks data.
    """
    socketio.emit(
        "trip updated",
        {"tripId": str(trip_id), "kind": kind},
        namespace=NAMESPACE,
        to=updates_room(trip_id),
    )


class TripChatNamespace(Namespace):
    """Real-time trip chat. Clients authenticate with their app JWT."""

    connected_users = {}

    def trigger_event(self, event, *args):
        # Event names like "chat message" contain a space; Flask-SocketIO looks
        # for a method named on_<event> literally, so map spaces to underscores.
        return super().trigger_event((event or "").replace(" ", "_"), *args)

    def on_connect(self, auth=None):
        token = auth.get("token") if isinstance(auth, dict) else None
        if not token:
            return False
        try:
            user_id = decode_token(token)["sub"]
        except Exception as e:  # invalid or expired token
            current_app.logger.info("Chat connect rejected: %s", e)
            return False
        self.connected_users[request.sid] = user_id
        return True

    def on_disconnect(self, *args):
        self.connected_users.pop(request.sid, None)

    def _member_trip(self, trip_id):
        """Return (trip, user ObjectId) if the connected user belongs to the trip."""
        user_id = self.connected_users.get(request.sid)
        if not user_id:
            return None, None
        try:
            trip_obj_id = ObjectId(trip_id)
            user_obj_id = ObjectId(user_id)
        except (errors.InvalidId, TypeError):
            return None, None
        trip = current_app.db.trips.find_one({"_id": trip_obj_id, "members": user_obj_id})
        return trip, user_obj_id

    def _error(self, message):
        self.emit("error", {"message": message}, room=request.sid)

    def on_joinTripRoom(self, trip_id):
        trip, _ = self._member_trip(trip_id)
        if not trip:
            return self._error("You're not a member of this trip.")

        # Use the canonical id as the room name, so differently written ids
        # for the same trip can't split or spoof rooms.
        join_room(str(trip["_id"]))
        docs = (
            current_app.db[TripChatMessage.collection]
            .find({"tripId": trip["_id"]})
            .sort("timestamp", -1)
            .limit(HISTORY_LIMIT)
        )
        history = [TripChatMessage.from_dict(d).to_json() for d in docs][::-1]
        self.emit("historical messages", history, room=request.sid)

    def on_watchTrip(self, trip_id):
        """Subscribe to live updates for a trip's itinerary, ideas and expenses."""
        trip, _ = self._member_trip(trip_id)
        if not trip:
            return self._error("You're not a member of this trip.")
        join_room(updates_room(trip["_id"]))

    def on_chat_message(self, data):
        data = data if isinstance(data, dict) else {}
        trip_id = data.get("tripId")
        text = (data.get("text") or "").strip()
        if not text:
            return
        if len(text) > MAX_MESSAGE_LENGTH:
            return self._error("That message is too long.")

        trip, user_obj_id = self._member_trip(trip_id)
        if not trip:
            return self._error("You're not a member of this trip.")

        user = current_app.db.users.find_one({"_id": user_obj_id}, {"username": 1})
        message = TripChatMessage(
            trip_id=trip["_id"],
            sender_id=user_obj_id,
            sender_username=user.get("username") if user else None,
            text=text,
        )
        current_app.db[TripChatMessage.collection].insert_one(message.to_dict())
        self.emit("chat message", message.to_json(), room=str(trip["_id"]))


socketio.on_namespace(TripChatNamespace(NAMESPACE))
