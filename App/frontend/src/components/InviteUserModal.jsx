import React, { useState } from "react";
import { Dialog } from "@headlessui/react";
import { TripAPI } from "../adapters/apiAdapter"; // Adjust path if necessary
import { UserPlus, Send, X } from "lucide-react"; // Note: Removed Mail icon

export default function InviteUserModal({ isOpen, onClose, tripId }) {
  const [identifier, setIdentifier] = useState("");
  const [error, setError] = useState("");
  const [isInviting, setIsInviting] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  const handleInvite = async () => {
    setError("");
    setSuccessMessage("");
    if (!identifier.trim()) {
      setError("Please enter a username.");
      return;
    }

    setIsInviting(true);

    try {
      const res = await TripAPI.inviteUserByUsername(tripId, identifier.trim());
      setSuccessMessage(res.message || "User invited successfully!");
      setIdentifier("");
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setIsInviting(false);
    }
  };

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      {/* Overlay */}
      <div className="fixed inset-0 bg-ink/40" aria-hidden="true" />

      <div className="fixed inset-0 flex items-end justify-center p-4 sm:items-center">
        {/* Modal Panel */}
        <Dialog.Panel className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-surface p-6 shadow-pop">
          {/*  Header */}
          <div className="mb-5">
            <div className="hidden"></div>
            <UserPlus className="hidden" />
            <Dialog.Title className="text-lg font-semibold text-slate-900">
              Invite User to Trip
            </Dialog.Title>
          </div>

          {/* Input field */}
          <div className="mb-6">
            <label htmlFor="invite-field" className="mb-1.5 block text-sm font-medium text-slate-700">
              Username
            </label>
            <input id="invite-field"
              type="text"
              placeholder="Enter username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm"
            />
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            {successMessage && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{successMessage}</p>}
          </div>

          {/*Button Container */}
          <div className="mt-6 flex gap-2">
            {/* Cancel Button */}
            <button
              onClick={onClose}
              disabled={isInviting}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-surface px-4 h-10 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:bg-slate-50"
            >
              <span className="relative z-10 flex items-center justify-center">
                <X className="h-4 w-4" />
                Cancel
              </span>
              <div className="hidden" />
            </button>

            {/* Send Invite Button */}
            <button
              onClick={handleInvite}
              disabled={isInviting}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 h-10 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 dark:hover:bg-brand-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isInviting ? (
                <div className="flex items-center justify-center">
                  <div className="animate-spin rounded-full h-6 w-6 border-2 border-white/30 border-t-white mr-3"></div>
                  <span>Sending...</span>
                </div>
              ) : (
                <span className="relative z-10 flex items-center justify-center">
                  <Send className="h-4 w-4" />
                  Send Invite
                </span>
              )}
              <div className="hidden" />
            </button>
          </div>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}