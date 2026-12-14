import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthAPI } from "../adapters/apiAdapter";
import { useUser } from "../context/UserContext";

// Starts a guest demo session and lands the visitor on their dashboard.
export default function useStartDemo() {
  const navigate = useNavigate();
  const ctx = useUser();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  const startDemo = async () => {
    setError("");
    setStarting(true);
    try {
      await AuthAPI.startDemo();
      await ctx?.refreshUser?.();
      navigate("/dashboard");
    } catch (err) {
      setError(err.message || "Couldn't start the demo. Please try again.");
    } finally {
      setStarting(false);
    }
  };

  return { startDemo, starting, error };
}
