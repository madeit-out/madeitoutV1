import React, { useState, useEffect } from 'react';
import { Dialog } from '@headlessui/react';
import { TripAPI } from '../adapters/apiAdapter';
import { format, parseISO } from 'date-fns';

export default function EditTripModal({ isOpen, onClose, onTripUpdated, trip }) {
  const [formData, setFormData] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (trip) {
      const arrivalDate = trip.arrival ? format(parseISO(trip.arrival), "yyyy-MM-dd'T'HH:mm") : '';
      const departureDate = trip.departure ? format(parseISO(trip.departure), "yyyy-MM-dd'T'HH:mm") : '';
        
      setFormData({
        title: trip.title || '',
        destination: trip.destination || '',
        arrival: arrivalDate,
        departure: departureDate,
        budget: trip.budget || '',
        description: trip.description || '',
        cover_image_url: trip.cover_image_url || '',
        is_public: trip.is_public || false,
      });
      setError('');
    }
  }, [trip]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    
    if (new Date(formData.departure) < new Date(formData.arrival)) {
      setError("Departure date cannot be before the arrival date.");
      setSaving(false);
      return;
    }
    
    try {
      // Ensure budget is sent as a number
      const payload = {
        ...formData,
        budget: formData.budget ? parseFloat(formData.budget) : null,
      };
      await TripAPI.updateTrip(trip._id, payload);
      onTripUpdated();
    } catch (err) {
      setError(err.message || 'Failed to save changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };
  
  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-ink/40" aria-hidden="true" />
      <div className="fixed inset-0 flex items-end justify-center p-4 sm:items-center">
        <Dialog.Panel className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-surface p-6 shadow-pop">
          <Dialog.Title as="h3" className="text-lg font-semibold text-slate-900 mb-5">
            Edit Your Trip
          </Dialog.Title>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="edit-trip-title" className="mb-1.5 block text-sm font-medium text-slate-700">Trip Title</label>
              <input id="edit-trip-title" name="title" value={formData.title || ''} onChange={handleChange} className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" />
            </div>
            
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <label htmlFor="edit-trip-destination" className="mb-1.5 block text-sm font-medium text-slate-700">Destination</label>
                    <input id="edit-trip-destination" name="destination" value={formData.destination || ''} onChange={handleChange} className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" />
                </div>
                
                {/* --- Budget Input Field --- */}
                <div>
                    <label htmlFor="edit-trip-budget" className="mb-1.5 block text-sm font-medium text-slate-700">Budget ($)</label>
                    <input id="edit-trip-budget" name="budget" type="number" placeholder="1500" value={formData.budget || ''} onChange={handleChange} className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" />
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-trip-arrival" className="mb-1.5 block text-sm font-medium text-slate-700">Arrival</label>
                <input id="edit-trip-arrival" name="arrival" type="datetime-local" value={formData.arrival || ''} onChange={handleChange} className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" />
              </div>
              <div>
                <label htmlFor="edit-trip-departure" className="mb-1.5 block text-sm font-medium text-slate-700">Departure</label>
                <input id="edit-trip-departure" name="departure" type="datetime-local" value={formData.departure || ''} onChange={handleChange} className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" />
              </div>
            </div>

            <div>
              <label htmlFor="edit-trip-description" className="mb-1.5 block text-sm font-medium text-slate-700">Description</label>
              <textarea id="edit-trip-description" name="description" value={formData.description || ''} onChange={handleChange} rows="3" className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm"></textarea>
            </div>
            
            <div>
              <label htmlFor="edit-trip-cover_image_url" className="mb-1.5 block text-sm font-medium text-slate-700">Cover Image URL</label>
              <input id="edit-trip-cover_image_url" name="cover_image_url" placeholder="https://example.com/image.jpg" value={formData.cover_image_url || ''} onChange={handleChange} className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" />
            </div>

            <div className="flex items-center space-x-3">
              <input id="is_public" name="is_public" type="checkbox" checked={formData.is_public || false} onChange={handleChange} className="h-4 w-4 rounded border-slate-300 text-accent focus:ring-brand-500" />
              <label htmlFor="is_public" className="text-sm font-medium text-slate-700">Make Trip Public</label>
            </div>

            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            
            <div className="flex items-center justify-between pt-2">
              <button type="button" onClick={() => { /* handleDelete logic here */ }} className="inline-flex items-center gap-2 rounded-lg px-3 h-10 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">Delete Trip</button>
              <div className="flex gap-2">
                <button type="button" onClick={onClose} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-surface px-4 h-10 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:bg-slate-50">Cancel</button>
                <button type="submit" disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 h-10 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 dark:hover:bg-brand-500 disabled:opacity-50 disabled:cursor-not-allowed">{saving ? 'Saving...' : 'Save Changes'}</button>
              </div>
            </div>
          </form>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}