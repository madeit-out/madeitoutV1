import { useEffect, useRef, useState } from "react";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { MessageCircle, Send, X } from "lucide-react";
import { format, isToday, parseISO } from "date-fns";
import { connectTripChat } from "../adapters/socketAdapters";
import { useUser } from "../context/UserContext";
import Avatar from "./ui/Avatar";
import Button from "./ui/Button";
import { inputClasses } from "./ui/Field";

const statusStyles = {
  online: ["bg-emerald-500", "Live"],
  connecting: ["bg-amber-400", "Connecting…"],
  offline: ["bg-slate-300", "Offline"],
};

function timeLabel(ts) {
  if (!ts) return "";
  const d = parseISO(ts);
  return isToday(d) ? format(d, "h:mm a") : format(d, "MMM d, h:mm a");
}

export default function TripChatModal({ isOpen, onClose, tripId }) {
  const { user } = useUser() || {};
  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState("connecting");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const chatRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!isOpen || !tripId) return undefined;
    setMessages([]);
    setError("");
    const chat = connectTripChat(tripId, {
      onHistory: setMessages,
      onMessage: (msg) => setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg])),
      onStatus: (s) => {
        setStatus(s);
        if (s === "online") setError("");
      },
      onError: (err) => setError(err?.message || "Something went wrong with chat."),
    });
    chatRef.current = chat;
    return () => chat.close();
  }, [isOpen, tripId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  const handleSend = (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (chatRef.current?.send(text)) setDraft("");
  };

  const [dot, label] = statusStyles[status] || statusStyles.offline;

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-slate-900/40" aria-hidden="true" />
      <div className="fixed inset-y-0 right-0 flex w-full max-w-md">
        <DialogPanel className="flex h-full w-full flex-col bg-white shadow-pop">
          <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <DialogTitle className="font-semibold text-slate-900">Trip chat</DialogTitle>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                <span className={`h-2 w-2 rounded-full ${dot}`} /> {label}
              </p>
            </div>
            <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Close chat">
              <X className="h-5 w-5" />
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-4" aria-live="polite">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
                <MessageCircle className="h-8 w-8 text-slate-300" />
                <p className="mt-2 text-sm">No messages yet. Say hi to the group.</p>
              </div>
            ) : (
              messages.map((m) => {
                const mine = user && m.senderId === user._id;
                const name = m.senderUsername || "Traveler";
                return (
                  <div key={m._id} className={`flex items-end gap-2 ${mine ? "flex-row-reverse" : ""}`}>
                    {!mine && <Avatar name={name} size="sm" />}
                    <div className={`max-w-[75%] ${mine ? "text-right" : ""}`}>
                      {!mine && <p className="mb-1 text-xs font-medium text-slate-500">{name}</p>}
                      <p
                        className={`inline-block whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-left text-sm ${
                          mine ? "rounded-br-sm bg-slate-900 text-white" : "rounded-bl-sm bg-slate-100 text-slate-800"
                        }`}
                      >
                        {m.text}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">{timeLabel(m.timestamp)}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {error && <p className="mx-5 mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{error}</p>}
          <form onSubmit={handleSend} className="flex gap-2 border-t border-slate-200 p-4">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className={inputClasses}
              placeholder="Message the group"
              maxLength={2000}
              aria-label="Message"
            />
            <Button type="submit" size="icon" disabled={!draft.trim() || status !== "online"} aria-label="Send message">
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </DialogPanel>
      </div>
    </Dialog>
  );
}
