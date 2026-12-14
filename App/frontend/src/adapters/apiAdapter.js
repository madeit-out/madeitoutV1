// src/adapters/apiAdapter.js

import axios from "axios";

// Create the base axios instance
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach token before every request using an interceptor
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor for better error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Handle common errors
    // A 401 from the sign-in form just means wrong credentials: let the form
    // show the error instead of reloading the page and wiping it.
    const isAuthAttempt = /\/auth\/(login|register|exchange)$/.test(error.config?.url || "");
    if (error.response?.status === 401 && !isAuthAttempt) {
      // Token expired or invalid
      localStorage.removeItem("token");
      window.location.href = "/signin"; // Redirect to login
    }

    // Enhance error messages
    const message =
      error.response?.data?.error || error.message || "An error occurred";
    error.message = message;

    return Promise.reject(error);
  }
);

// -------------------------
// Auth API
// -------------------------
export const AuthAPI = {
  signUp: async (userData) => {
    const res = await api.post("/auth/register", userData);
    return res.data;
  },

  signIn: async (credentials) => {
    const res = await api.post("/auth/login", credentials);
    // Save token on successful login
    if (res.data.access_token) {
      localStorage.setItem("token", res.data.access_token);
    }
    return res.data;
  },

  // Starts a private guest session pre-filled with sample trips.
  startDemo: async () => {
    const res = await api.post("/auth/demo");
    if (res.data.access_token) {
      localStorage.setItem("token", res.data.access_token);
    }
    return res.data;
  },

  getUser: async () => {
    const res = await api.get("/auth/me");
    return res.data;
  },

  logout: () => {
    localStorage.removeItem("token");
  },

  updateProfile: async (userData) => {
    const res = await api.put("/auth/me", userData);
    return res.data;
  },
  signInWithGoogle: () => {
    // This will redirect the browser directly
    window.location.href = `${import.meta.env.VITE_API_URL}/auth/google_login`;
  },

  // Trades the one-time code from the Google OAuth redirect for a real
  // access token, so the token itself never sits in the URL.
  exchangeCode: async (code) => {
    const res = await api.post("/auth/exchange", { code });
    if (res.data.access_token) {
      localStorage.setItem("token", res.data.access_token);
    }
    return res.data;
  },
};

// -------------------------
// Trip API
// -------------------------
export const TripAPI = {
  // Create a new trip with enhanced fields
  createTrip: async (tripData) => {
    // Ensure dates are in ISO format
    const formattedData = {
      ...tripData,
      arrival: tripData.arrival
        ? new Date(tripData.arrival).toISOString()
        : undefined,
      departure: tripData.departure
        ? new Date(tripData.departure).toISOString()
        : undefined,
    };

    const res = await api.post("/trips/", formattedData);
    return res.data;
  },

  // Invite user by email
  inviteUser: async (tripId, email) => {
    // Changed identifier to email
    const res = await api.post(`/trips/${tripId}/invite`, {
      email: email,
    }); // Backend expects 'identifier'
    return res.data;
  },
  // Invite user by username
  inviteUserByUsername: async (tripId, username) => {
    const res = await api.post(`/trips/${tripId}/invite_by_username`, {
      username: username,
    });
    return res.data;
  },

  // Get a specific trip by ID
  getTrip: async (tripId) => {
    const res = await api.get(`/trips/${tripId}`);
    return res.data;
  },

  // Itinerary stops with coordinates for the map view
  getTripMap: async (tripId) => {
    const res = await api.get(`/trips/${tripId}/map`);
    return res.data;
  },

  // Get all trips for the current user (enhanced with member info)
  getUserTrips: async () => {
    const res = await api.get("/trips/my-trips");
    return res.data;
  },

  // Get dashboard statistics
  getDashboardStats: async () => {
    const res = await api.get("/trips/dashboard-stats");
    return res.data;
  },

  // Update trip details (owner only) with enhanced fields
  updateTrip: async (tripId, tripData) => {
    const formattedData = { ...tripData };
    if (formattedData.arrival) {
      formattedData.arrival = new Date(formattedData.arrival).toISOString();
    }
    if (formattedData.departure) {
      formattedData.departure = new Date(formattedData.departure).toISOString();
    }
    // destination, description, is_public, cover_image_url, budget are passed as is
    // memberEmails is not updated via this route, handled by invite/remove

    const res = await api.put(`/trips/${tripId}`, formattedData);
    return res.data;
  },

  getPendingInvites: async () => {
    const res = await api.get("/trips/pending-invites");
    return res.data;
  },

  // Add user to trip by email (backend now expects email)
  addUserToTrip: async (tripId, email) => {
    // Changed userData to email
    const res = await api.post(`/trips/${tripId}/add-user`, { email }); // Send email
    return res.data;
  },

  // Remove user from trip (owner only)
  removeUserFromTrip: async (tripId, userId) => {
    // userId is still the ObjectId string
    const res = await api.post(`/trips/${tripId}/remove-user`, {
      user_id: userId,
    });
    return res.data;
  },

  // Search users by username (for adding to trips) - kept as is for general search
  searchUsers: async (query) => {
    const res = await api.get(`/users/search?q=${encodeURIComponent(query)}`);
    return res.data;
  },
  deleteTrip: async (tripId) => {
    const res = await api.delete(`/trips/${tripId}`);
    return res.data;
  },

  acceptInvite: async (tripId) => {
    const res = await api.post(`/trips/${tripId}/accept-invite`);
    return res.data;
  },
};

// -------------------------
// User API (if you need these)
// -------------------------
export const UserAPI = {
  // Get user profile - backend /auth/me returns full user object
  getProfile: async (userId) => {
    // This might be redundant if /auth/me is used for current user
    const res = await api.get(`/users/${userId}`); // Assuming a /users/<id> route exists
    return res.data;
  },

  // Update user profile
  updateProfile: async (userData) => {
    const res = await api.put("/users/profile", userData); // Assuming a /users/profile route exists
    return res.data;
  },

  // Search users
  searchUsers: async (query) => {
    const res = await api.get(`/users/search?q=${encodeURIComponent(query)}`);
    return res.data;
  },
};

// -------------------------
// Event API
// -------------------------
export const EventAPI = {
  createEvent: async (tripId, eventData) => {
    const res = await api.post("/events/", { ...eventData, trip_id: tripId });
    return res.data;
  },
  getTripEvents: async (tripId) => {
    const res = await api.get(`/events/${tripId}`);
    return res.data;
  },
  updateEvent: async (eventId, eventData) => {
    const res = await api.put(`/events/event/${eventId}`, eventData);
    return res.data;
  },
  deleteEvent: async (eventId) => {
    const res = await api.delete(`/events/event/${eventId}`);
    return res.data;
  },
};

// -------------------------
// AI API
// -------------------------
export const AiAPI = {
  // Gemini runs on the backend, so the API key never reaches the browser.
  // Turns "4 days in Lisbon, mid budget" into an editable trip draft.
  draftTrip: async (prompt, startDate) => {
    const res = await api.post("/ai/trip-draft", { prompt, start_date: startDate });
    return res.data;
  },
  // Saves a reviewed draft as a trip with all of its events in one request.
  saveDraft: async (draft) => {
    const res = await api.post("/ai/trip-draft/save", { draft });
    return res.data;
  },
};

// -------------------------
// Group planning API (activity ideas, votes and shared expenses)
// -------------------------
export const GroupAPI = {
  getProposals: async (tripId) => (await api.get(`/trips/${tripId}/proposals`)).data,
  propose: async (tripId, idea) => (await api.post(`/trips/${tripId}/proposals`, idea)).data,
  // value: 1 (I'm in), -1 (not for me) or 0 (clear my vote).
  vote: async (tripId, proposalId, value) =>
    (await api.post(`/trips/${tripId}/proposals/${proposalId}/vote`, { value })).data,
  promote: async (tripId, proposalId, times) =>
    (await api.post(`/trips/${tripId}/proposals/${proposalId}/promote`, times)).data,
  removeProposal: async (tripId, proposalId) =>
    (await api.delete(`/trips/${tripId}/proposals/${proposalId}`)).data,

  getExpenses: async (tripId) => (await api.get(`/trips/${tripId}/expenses`)).data,
  addExpense: async (tripId, expense) => (await api.post(`/trips/${tripId}/expenses`, expense)).data,
  deleteExpense: async (tripId, expenseId) =>
    (await api.delete(`/trips/${tripId}/expenses/${expenseId}`)).data,
  // Records that `from` paid `to` back.
  settle: async (tripId, payment) => (await api.post(`/trips/${tripId}/settle`, payment)).data,
};

// -------------------------
// Travel API (flights + hotels)
// -------------------------
// Provider keys (Duffel, LiteAPI) live on the backend. Without them the
// backend answers with labelled demo results.
export const TravelAPI = {
  status: async () => {
    const res = await api.get("/travel/status");
    return res.data;
  },
  searchFlights: async (params) => {
    const res = await api.get("/travel/flights", { params });
    return res.data;
  },
  searchHotels: async (params) => {
    const res = await api.get("/travel/hotels", { params });
    return res.data;
  },
  // Saves a flight or hotel result into a trip's itinerary as events.
  addToTrip: async (tripId, kind, item, source) => {
    const res = await api.post(`/travel/trips/${tripId}/add`, { kind, item, source });
    return res.data;
  },
};
