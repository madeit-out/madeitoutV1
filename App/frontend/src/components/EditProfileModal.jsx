import React, { useState, useEffect } from 'react';
import { Dialog } from '@headlessui/react';
import { AuthAPI } from '../adapters/apiAdapter';

export default function EditProfileModal({ isOpen, onClose, onProfileUpdated, currentUser }) {
  const [formData, setFormData] = useState({
    username: '',
    bio: '',
    profile_picture_url: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (currentUser && isOpen) {
      setFormData({
        username: currentUser.username || '',
        bio: currentUser.bio || '',
        profile_picture_url: currentUser.profile_picture_url || '',
      });
      setError('');
    }
  }, [currentUser, isOpen]);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    
    try {
      await AuthAPI.updateProfile(formData);
      onProfileUpdated();
    } catch (err) {
      setError(err.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-ink/40" aria-hidden="true" />
      <div className="fixed inset-0 flex items-end justify-center p-4 sm:items-center">
        <Dialog.Panel className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-surface p-6 shadow-pop">
          <Dialog.Title as="h3" className="text-lg font-semibold text-slate-900 mb-5">Edit Profile</Dialog.Title>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="profile-username" className="mb-1.5 block text-sm font-medium text-slate-700">Username</label>
              <input id="profile-username" name="username" value={formData.username} onChange={handleChange} className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" />
            </div>
            <div>
              <label htmlFor="profile-bio" className="mb-1.5 block text-sm font-medium text-slate-700">Bio</label>
              <textarea id="profile-bio" name="bio" value={formData.bio} onChange={handleChange} rows="4" className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm"></textarea>
            </div>
            <div>
              <label htmlFor="profile-profile_picture_url" className="mb-1.5 block text-sm font-medium text-slate-700">Profile Picture URL</label>
              <input id="profile-profile_picture_url" name="profile_picture_url" value={formData.profile_picture_url} onChange={handleChange} className="block w-full rounded-lg border-0 bg-surface px-3 py-2.5 text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-500 focus:ring-2 focus:ring-inset focus:ring-brand-500 focus:outline-none sm:text-sm" />
            </div>
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-surface px-4 h-10 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-inset ring-slate-300 hover:bg-slate-50">Cancel</button>
              <button type="submit" disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 h-10 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 dark:hover:bg-brand-500 disabled:opacity-50 disabled:cursor-not-allowed">{saving ? 'Saving...' : 'Save Changes'}</button>
            </div>
          </form>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}