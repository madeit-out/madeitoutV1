import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthAPI } from "../adapters/apiAdapter";
import { User, Mail, Lock, Eye, EyeOff, Sparkles } from "lucide-react";
import Button from "./ui/Button";
import Field from "./ui/Field";
import useStartDemo from "../hooks/useStartDemo";
import { useUser } from "../context/UserContext";

function SignUp() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    username: "",
    email: "",
    password: "",
  });

  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { startDemo, starting, error: demoError } = useStartDemo();
  const userContext = useUser();

  const handleChange = (e) => {
    const { name, value } = e.target;
    
    // Input validation and restrictions
    if (name === "username") {
      // Username validation - only allow alphanumeric and underscores, 3-20 characters
      const usernameRegex = /^[a-zA-Z0-9_]*$/;
      if (value === "" || usernameRegex.test(value)) {
        setFormData((prev) => ({
          ...prev,
          [name]: value.toLowerCase().trim(),
        }));
      }
    } else if (name === "email") {
      // Email validation - only allow valid email characters
      const emailRegex = /^[a-zA-Z0-9@._-]*$/;
      if (value === "" || emailRegex.test(value)) {
        setFormData((prev) => ({
          ...prev,
          [name]: value.toLowerCase().trim(),
        }));
      }
    } else if (name === "password") {
      // Password validation - allow alphanumeric and special characters
      const passwordRegex = /^[a-zA-Z0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]*$/;
      if (passwordRegex.test(value) || value === "") {
        setFormData((prev) => ({
          ...prev,
          [name]: value.trim(),
        }));
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    const { username, email, password } = formData;
    
    // Frontend validation
    if (!username || !email || !password) {
      setError("Please fill in all fields.");
      setIsLoading(false);
      return;
    }

    if (username.length < 3 || username.length > 20) {
      setError("Username must be between 3 and 20 characters.");
      setIsLoading(false);
      return;
    }
    
    // Password strength check (optional but good practice)
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      setIsLoading(false);
      return;
    }

    try {
      const res = await AuthAPI.signUp(formData);
      if (res.access_token) {
        localStorage.setItem("token", res.access_token);
        await userContext?.refreshUser?.();
        navigate("/dashboard");
      }
    } catch (err) {
      setError(err.message || "An error occurred during sign up.");
    } finally {
      setIsLoading(false);
    }
  };

  const togglePasswordVisibility = () => {
    setShowPassword(!showPassword);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Create your account</h1>
      <p className="mt-2 text-sm text-slate-600">
        Already have one?{" "}
        <Link to="/signin" className="font-semibold text-brand-600 hover:text-brand-700">
          Sign in
        </Link>
      </p>

      <form onSubmit={handleSubmit} className="mt-8 space-y-5" noValidate>
        <Field
          label="Username"
          icon={User}
          type="text"
          name="username"
          autoComplete="username"
          value={formData.username}
          onChange={handleChange}
          required
          placeholder="Choose a username"
          hint="3 to 20 letters, numbers or underscores. Friends use it to invite you."
        />
        <Field
          label="Email"
          icon={Mail}
          type="email"
          name="email"
          autoComplete="email"
          value={formData.email}
          onChange={handleChange}
          required
          placeholder="Enter your email"
        />
        <Field
          label="Password"
          icon={Lock}
          type={showPassword ? "text" : "password"}
          name="password"
          autoComplete="new-password"
          value={formData.password}
          onChange={handleChange}
          required
          placeholder="Create a password"
          hint="At least 8 characters."
          trailing={
              <button
                type="button"
                onClick={togglePasswordVisibility}
                className="text-slate-400 hover:text-slate-600"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            }
        />

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
          {isLoading ? "Creating account…" : "Create account"}
        </Button>
      </form>

        <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
          <span className="h-px flex-1 bg-slate-200" /> or <span className="h-px flex-1 bg-slate-200" />
        </div>

        <Button variant="secondary" size="lg" className="w-full" onClick={startDemo} disabled={starting}>
          <Sparkles className="h-4 w-4 text-brand-600" />
          {starting ? "Setting up your demo…" : "Explore the demo instead"}
        </Button>
        {demoError && <p className="mt-2 text-center text-sm text-red-600">{demoError}</p>}
    </div>
  );
}

export default SignUp;
