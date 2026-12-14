from datetime import datetime

from bson import ObjectId

MAX_MESSAGE_LENGTH = 2000


class TripChatMessage:
    """A message in a trip's group chat, stored in the trip_chats collection."""

    collection = "trip_chats"

    def __init__(self, trip_id, sender_id, text, sender_username=None, timestamp=None, _id=None):
        self._id = ObjectId(_id) if _id else ObjectId()
        self.trip_id = ObjectId(trip_id)
        self.sender_id = ObjectId(sender_id)
        self.sender_username = sender_username
        self.text = text
        self.timestamp = timestamp or datetime.utcnow()

    @classmethod
    def from_dict(cls, data):
        return cls(
            _id=data.get("_id"),
            trip_id=data["tripId"],
            sender_id=data["senderId"],
            sender_username=data.get("senderUsername"),
            text=data.get("text", ""),
            timestamp=data.get("timestamp"),
        )

    def to_dict(self):
        """MongoDB document (keeps ObjectIds)."""
        return {
            "_id": self._id,
            "tripId": self.trip_id,
            "senderId": self.sender_id,
            "senderUsername": self.sender_username,
            "text": self.text,
            "timestamp": self.timestamp,
        }

    def to_json(self):
        return {
            "_id": str(self._id),
            "tripId": str(self.trip_id),
            "senderId": str(self.sender_id),
            "senderUsername": self.sender_username,
            "text": self.text,
            "timestamp": self.timestamp.isoformat() + "Z"
            if isinstance(self.timestamp, datetime)
            else self.timestamp,
        }
