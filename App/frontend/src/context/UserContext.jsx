import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { AuthAPI, TripAPI } from "../adapters/apiAdapter";

const UserContext = createContext(null);

export const useUser = () => useContext(UserContext);

export const UserProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [trips, setTrips] = useState([]);
  const [loadingTrips, setLoadingTrips] = useState(false);

  // Function to fetch trips
  const fetchTrips = useCallback(async () => {
    if (!user) {
      setTrips([]);
      return;
    }

    setLoadingTrips(true);
    try {
      const data = await TripAPI.getUserTrips();
      setTrips(data || []); // Ensure we always set an array
    } catch (err) {
      console.error("Context Error: Failed to fetch trips:", err);
      setTrips([]);
    } finally {
      setLoadingTrips(false);
    }
  }, [user]);

  // Load (or reload) the signed-in user from the stored token.
  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem("token");

    if (!token) {
      setUser(null);
      setTrips([]);
      setLoadingUser(false);
      return null;
    }

    setLoadingUser(true);
    try {
      const data = await AuthAPI.getUser();
      setUser(data);
      return data;
    } catch (err) {
      console.error("UserContext Error: Failed to fetch user:", err);
      localStorage.removeItem("token");
      setUser(null);
      setTrips([]);
      return null;
    } finally {
      setLoadingUser(false);
    }
  }, []);

  const signOut = useCallback(() => {
    AuthAPI.logout();
    setUser(null);
    setTrips([]);
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Fetch trips when user is set
  useEffect(() => {
    if (user && !loadingUser) {
      fetchTrips();
    } else if (!user) {
      setTrips([]);
    }
  }, [user, loadingUser]);

  const value = {
    user,
    setUser,
    loadingUser,
    trips,
    loadingTrips,
    refreshTrips: fetchTrips,
    refreshUser,
    signOut,
  };

  return (
    <UserContext.Provider value={value}>
      {children}
    </UserContext.Provider>
  );
};