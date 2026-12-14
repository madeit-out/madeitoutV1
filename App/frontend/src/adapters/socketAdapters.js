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
