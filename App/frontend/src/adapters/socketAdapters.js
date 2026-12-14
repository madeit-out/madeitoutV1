import { io } from "socket.io-client";

// In production the API and the app share an origin, so default to it.
const URL =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.DEV ? "http://127.0.0.1:5000" : window.location.origin);

/**
 * Opens a connection to one trip's chat room, authenticated with the app's
 * own JWT. Returns { send, close }.
 */
export function connectTripChat(tripId, { onHistory, onMessage, onStatus, onError } = {}) {
  const token = localStorage.getItem("token");
  if (!token) {
    onStatus?.("offline");
    onError?.({ message: "Please sign in to use chat." });
    return { send: () => false, close: () => {} };
  }

  const socket = io(`${URL}/chat`, {
    auth: { token },
    reconnectionAttempts: 5,
    timeout: 10000,
  });

  onStatus?.("connecting");
  socket.on("connect", () => {
    onStatus?.("online");
    socket.emit("joinTripRoom", tripId);
  });
  socket.on("disconnect", () => onStatus?.("offline"));
  socket.on("connect_error", () => {
    onStatus?.("offline");
    onError?.({ message: "Can't reach chat right now. Retrying…" });
  });
  socket.on("historical messages", (msgs) => onHistory?.(Array.isArray(msgs) ? msgs : []));
  socket.on("chat message", (msg) => onMessage?.(msg));
  socket.on("error", (err) => onError?.(err));

  return {
    send: (text) => {
      if (!socket.connected) return false;
      socket.emit("chat message", { tripId, text });
      return true;
    },
    close: () => socket.disconnect(),
  };
}

/**
 * Listens for changes to a trip's itinerary, ideas and expenses made by other
 * members. Calls onUpdate(kind) with "events", "proposals" or "expenses".
 * Returns a function that stops listening.
 */
export function watchTrip(tripId, onUpdate) {
  const token = localStorage.getItem("token");
  if (!token || !tripId) return () => {};

  const socket = io(`${URL}/chat`, { auth: { token }, reconnectionAttempts: 5, timeout: 10000 });
  // (Re)join on every connect, so updates resume after a dropped connection.
  socket.on("connect", () => socket.emit("watchTrip", tripId));
  socket.on("trip updated", (msg) => {
    if (msg?.tripId === tripId) onUpdate?.(msg.kind);
  });
  return () => socket.disconnect();
}
