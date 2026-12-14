import React, { useState, useEffect } from "react";
import { Dialog } from "@headlessui/react";
import { EventAPI } from "../adapters/apiAdapter";
import { format, parseISO } from 'date-fns';
import { Calendar, MapPin, Clock, DollarSign, FileText, Plus, Save } from "lucide-react";

export default function CreateEventModal({
  isOpen,
  onClose,
  tripId,
  onEventSaved,
  eventToEdit,
}) {
  const isEditing = !!eventToEdit;

  const getInitialFormState = () => ({
    title: "", location: "", start_time: "", end_time: "",
    notes: "", type: "activity", cost: "", status: "planned",
  });

  const [formData, setFormData] = useState(getInitialFormState());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      if (isEditing && eventToEdit) {
        setFormData({
          title: eventToEdit.title || '',
          location: eventToEdit.location || '',
          notes: eventToEdit.notes || '',
          type: eventToEdit.type || 'activity',
          status: eventToEdit.status || 'planned',
          cost: eventToEdit.cost || '',
          start_time: eventToEdit.start_time ? format(parseISO(eventToEdit.start_time), "yyyy-MM-dd'T'HH:mm") : '',
          end_time: eventToEdit.end_time ? format(parseISO(eventToEdit.end_time), "yyyy-MM-dd'T'HH:mm") : '',
        });
      } else {
        setFormData(getInitialFormState());
      }
    }
  }, [isOpen, eventToEdit, isEditing]);

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const payload = {
        ...formData,
        cost: formData.cost ? parseFloat(formData.cost) : null,
      };

      if (isEditing) {
        await EventAPI.updateEvent(eventToEdit._id, payload);
      } else {
        await EventAPI.createEvent(tripId, payload);
      }
      
      onEventSaved();
      onClose();
    } catch (err) {
      setLoading(false);
      setError(err.message || "Failed to save event");
    }
  };

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-ink/40" aria-hidden="true" />
      <div className="fixed inset-0 flex items-end justify-center p-4 sm:items-center">
        <Dialog.Panel className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-surface p-6 shadow-pop">
          <div className="mb-5">
            <div className="hidden"></div>
            <Calendar className="hidden" />
            <Dialog.Title className="text-lg font-semibold text-slate-900">
              {isEditing ? "Edit Event" : "Create New Event"}
            </Dialog.Title>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="group">
              <label htmlFor="event-title" className="mb-1.5 block text-sm font-medium text-slate-700">Event Title</label>
              <input id="event-title" 
                name="title" 
                type="text" 
                placeholder="Flight to Tokyo, Museum Visit, etc." 
                value={formData.title} 
                onChange={handleChange} 
                required 
                className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" 
              />
            </div>

            <div className="group">
              <label htmlFor="event-location" className="mb-1.5 block text-sm font-medium text-slate-700">
                <MapPin className="mr-1.5 inline h-4 w-4 text-slate-400" />
                Location
              </label>
              <input id="event-location" 
                name="location" 
                type="text" 
                placeholder="Airport, Hotel, Restaurant, etc." 
                value={formData.location} 
                onChange={handleChange} 
                className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" 
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="group">
                <label htmlFor="event-type" className="mb-1.5 block text-sm font-medium text-slate-700">Event Type</label>
                <select id="event-type" 
                  name="type" 
                  value={formData.type} 
                  onChange={handleChange} 
                  className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm"
                >
                  <option value="activity">Activity</option>
                  <option value="flight">Flight</option>
                  <option value="lodging">Lodging</option>
                  <option value="transport">Transport</option>
                  <option value="food">Food</option>
                </select>
              </div>
              <div className="group">
                <label htmlFor="event-status" className="mb-1.5 block text-sm font-medium text-slate-700">Status</label>
                <select id="event-status" 
                  name="status" 
                  value={formData.status} 
                  onChange={handleChange} 
                  className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm"
                >
                  <option value="planned">Planned</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="group">
              <label htmlFor="event-cost" className="mb-1.5 block text-sm font-medium text-slate-700">
                <DollarSign className="mr-1.5 inline h-4 w-4 text-slate-400" />
                Cost (Optional)
              </label>
              <input id="event-cost" 
                name="cost" 
                type="number" 
                placeholder="50.00" 
                value={formData.cost} 
                onChange={handleChange} 
                className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" 
                step="0.01" 
                min="0" 
              />
            </div>

            <div className="group">
              <label htmlFor="event-notes" className="mb-1.5 block text-sm font-medium text-slate-700">
                <FileText className="mr-1.5 inline h-4 w-4 text-slate-400" />
                Notes
              </label>
              <textarea id="event-notes" 
                name="notes" 
                placeholder="Confirmation numbers, special instructions, etc." 
                value={formData.notes} 
                onChange={handleChange} 
                className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" 
                rows={4}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="group">
                <label htmlFor="event-start_time" className="mb-1.5 block text-sm font-medium text-slate-700">
                  <Clock className="mr-1.5 inline h-4 w-4 text-slate-400" />
                  Start Time
                </label>
                <input id="event-start_time" 
                  name="start_time" 
                  type="datetime-local" 
                  value={formData.start_time} 
                  onChange={handleChange} 
                  required 
                  className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" 
                />
              </div>
              <div className="group">
                <label htmlFor="event-end_time" className="mb-1.5 block text-sm font-medium text-slate-700">
                  <Clock className="mr-1.5 inline h-4 w-4 text-slate-400" />
                  End Time
                </label>
                <input id="event-end_time" 
                  name="end_time" 
                  type="datetime-local" 
                  value={formData.end_time} 
                  onChange={handleChange} 
                  required 
                  className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" 
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg bg-red-50 px-3 py-2">
                <p className="text-sm text-red-700">{error}</p>
              </div>
            )}

            <div className="mt-6 flex gap-2">
              <button 
                type="button" 
                onClick={onClose} 
                disabled={loading} 
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-surface px-4 h-10 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:bg-slate-50"
              >
                <span className="relative z-10">Cancel</span>
                <div className="hidden" />
              </button>
              <button 
                type="submit" 
                disabled={loading} 
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 h-10 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 dark:hover:bg-brand-500 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <div className="flex justify-center items-center">
                    <div className="animate-spin rounded-full h-6 w-6 border-2 border-white/30 border-t-white mr-3"></div>
                    {isEditing ? "Saving..." : "Creating..."}
                  </div>
                ) : (
                  <span className="relative z-10 flex items-center justify-center">
                    {isEditing ? (
                      <>
                        <Save className="h-4 w-4" />
                        Save Changes
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" />
                        Create Event
                      </>
                    )}
                  </span>
                )}
                <div className="hidden" />
              </button>
            </div>
          </form>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}