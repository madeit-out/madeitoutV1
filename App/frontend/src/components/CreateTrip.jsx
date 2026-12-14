import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { TripAPI } from "../adapters/apiAdapter";
import { Calendar, MapPin, Users, DollarSign, Bot, Edit3, ArrowRight, ArrowLeft, Plus, Check } from "lucide-react";
import { Link } from "react-router-dom";
import Button from "./ui/Button";
import { inputClasses } from "./ui/Field";
import { useUser } from "../context/UserContext";

export default function CreateTrip() {
  const navigate = useNavigate();
  const { refreshTrips } = useUser();

  // Manual form states
  const [manualFormData, setManualFormData] = useState({
    title: "",
    destination: "",
    interests: "",
    memberUsernames: "", // CHANGED from memberEmails
    budget: ""
  });
  const [manualErrors, setManualErrors] = useState({});
  const [manualCurrentStep, setManualCurrentStep] = useState(0);

  // Common states
  const [isTripCreating, setIsTripCreating] = useState(false);
  const [error, setError] = useState("");
  const [datesEntered, setDatesEntered] = useState(false);
  const [manualDates, setManualDates] = useState({
    arrival: "",
    departure: "",
  });
  const [creationMethod, setCreationMethod] = useState(null); // 'ai' or 'manual'

  const manualSteps = [
    {
      title: "Trip Basics",
      description: "Give your trip a name and destination",
      fields: ["title", "destination"]
    },
    {
      title: "Additional Details",
      description: "Add interests, members, and budget",
      fields: ["interests", "memberUsernames", "budget"] // CHANGED field name
    }
  ];

  const handleManualDateChange = (e) => {
    setManualDates((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const handleStartPlanning = () => {
    if (!manualDates.arrival || !manualDates.departure) {
      setError("Please select both an arrival and departure date.");
      return;
    }
    if (new Date(manualDates.departure) <= new Date(manualDates.arrival)) {
      setError("Departure date must be after arrival date.");
      return;
    }
    setError("");
    setDatesEntered(true);
    // Set manual form dates as well
    setManualFormData(prev => ({
      ...prev,
      arrival: manualDates.arrival,
      departure: manualDates.departure,
    }));
  };

  // "Plan with AI" hands off to the AI trip builder, keeping the chosen start date.
  const selectCreationMethod = (method) => {
    if (method === "ai") {
      navigate("/plan-with-ai", { state: { startDate: manualDates.arrival } });
      return;
    }
    setCreationMethod(method);
  };

  // Manual form functions
  const handleManualInputChange = (e) => {
    const { name, value } = e.target;
    setManualFormData(prev => ({
      ...prev,
      [name]: value
    }));
    
    if (manualErrors[name]) {
      setManualErrors(prev => ({
        ...prev,
        [name]: ""
      }));
    }
  };

  const validateManualStep = (stepIndex) => {
    const stepErrors = {};
    const currentStepFields = manualSteps[stepIndex].fields;

    currentStepFields.forEach(field => {
      if (field === "title" && !manualFormData.title.trim()) {
        stepErrors.title = "Trip title is required";
      }
      if (field === "destination" && !manualFormData.destination.trim()) {
        stepErrors.destination = "Destination is required";
      }
      if (field === "memberUsernames" && manualFormData.memberUsernames) { // CHANGED from memberEmails
        const usernames = manualFormData.memberUsernames.split(",").map(username => username.trim()); // CHANGED variable name
        const invalidUsernames = usernames.filter(username => !username); // CHANGED validation check
        if (invalidUsernames.length > 0) {
          stepErrors.memberUsernames = "Please ensure all usernames are valid and not empty."; // CHANGED error message
        }
      }
      if (field === "budget" && manualFormData.budget && isNaN(parseFloat(manualFormData.budget))) {
        stepErrors.budget = "Please enter a valid number";
      }
    });

    setManualErrors(stepErrors);
    return Object.keys(stepErrors).length === 0;
  };

  const handleManualNext = () => {
    if (validateManualStep(manualCurrentStep)) {
      setManualCurrentStep(prev => Math.min(prev + 1, manualSteps.length - 1));
    }
  };

  const handleManualPrevious = () => {
    setManualCurrentStep(prev => Math.max(prev - 1, 0));
  };

  const handleFinalTripSubmission = async () => {
    setIsTripCreating(true);
    setError("");

    if (!validateManualStep(manualCurrentStep)) {
      setIsTripCreating(false);
      return;
    }

    const tripData = {
      title: manualFormData.title.trim(),
      destination: manualFormData.destination.trim(),
      arrival: manualDates.arrival,
      departure: manualDates.departure,
      memberUsernames: manualFormData.memberUsernames
        ? manualFormData.memberUsernames.split(",").map((username) => username.trim()).filter((username) => username)
        : [],
      budget: manualFormData.budget ? parseFloat(manualFormData.budget) : null,
    };

    try {
      const { trip: newTrip } = await TripAPI.createTrip(tripData);
      await refreshTrips();
      navigate(`/trips/${newTrip._id}/itinerary`);
    } catch (err) {
      console.error("Trip creation failed:", err);
      setError(err.message || "Failed to create trip. Please try again.");
    } finally {
      setIsTripCreating(false);
    }
  };

  const fieldClass = (hasError) =>
    `${inputClasses} ${hasError ? "ring-red-400 focus:ring-red-500" : ""}`;
  const Label = ({ htmlFor, children }) => (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-slate-700">
      {children}
    </label>
  );
  const FieldError = ({ id, children }) =>
    children ? (
      <p id={id} className="mt-1.5 text-sm text-red-600">
        {children}
      </p>
    ) : null;
  const errorProps = (key) =>
    manualErrors[key] ? { "aria-invalid": true, "aria-describedby": `trip-${key}-error` } : {};
  const IconInput = ({ icon: Icon, children }) => (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      {children}
    </div>
  );

  const renderManualStepContent = () => {
    switch (manualCurrentStep) {
      case 0:
        return (
          <div className="space-y-5">
            <div>
              <Label htmlFor="trip-title">Trip name</Label>
              <input
                id="trip-title"
                type="text"
                name="title"
                value={manualFormData.title}
                onChange={handleManualInputChange}
                {...errorProps("title")}
                    className={fieldClass(manualErrors.title)}
                placeholder="e.g., Summer in Paris"
              />
              <FieldError id="trip-title-error">{manualErrors.title}</FieldError>
            </div>
            <div>
              <Label htmlFor="trip-destination">Destination</Label>
              {IconInput({
                icon: MapPin,
                children: (
                  <input
                    id="trip-destination"
                    type="text"
                    name="destination"
                    value={manualFormData.destination}
                    onChange={handleManualInputChange}
                    {...errorProps("destination")}
                    className={`${fieldClass(manualErrors.destination)} pl-9`}
                    placeholder="e.g., Paris, France"
                  />
                ),
              })}
              <FieldError id="trip-destination-error">{manualErrors.destination}</FieldError>
            </div>
          </div>
        );

      case 1:
        return (
          <div className="space-y-5">
            <div>
              <Label htmlFor="trip-interests">Interests</Label>
              <textarea
                id="trip-interests"
                name="interests"
                value={manualFormData.interests}
                onChange={handleManualInputChange}
                className={`${inputClasses} resize-none`}
                rows="3"
                placeholder="e.g., museums, hiking, food tours, nightlife"
              />
            </div>
            <div>
              <Label htmlFor="trip-members">Invite friends</Label>
              {IconInput({
                icon: Users,
                children: (
                  <input
                    id="trip-members"
                    type="text"
                    name="memberUsernames"
                    value={manualFormData.memberUsernames}
                    onChange={handleManualInputChange}
                    {...errorProps("memberUsernames")}
                    className={`${fieldClass(manualErrors.memberUsernames)} pl-9`}
                    placeholder="username1, username2"
                  />
                ),
              })}
              <FieldError id="trip-memberUsernames-error">{manualErrors.memberUsernames}</FieldError>
              <p className="mt-1.5 text-xs text-slate-500">Separate usernames with commas. You can also invite people later.</p>
            </div>
            <div>
              <Label htmlFor="trip-budget">Budget (optional)</Label>
              {IconInput({
                icon: DollarSign,
                children: (
                  <input
                    id="trip-budget"
                    type="number"
                    name="budget"
                    value={manualFormData.budget}
                    onChange={handleManualInputChange}
                    {...errorProps("budget")}
                    className={`${fieldClass(manualErrors.budget)} pl-9`}
                    placeholder="1500"
                  />
                ),
              })}
              <FieldError id="trip-budget-error">{manualErrors.budget}</FieldError>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  const tripLength =
    manualDates.arrival && manualDates.departure && new Date(manualDates.departure) > new Date(manualDates.arrival)
      ? Math.round((new Date(manualDates.departure) - new Date(manualDates.arrival)) / (1000 * 60 * 60 * 24))
      : null;

  const stage = !datesEntered ? 0 : !creationMethod ? 1 : 2;
  const stages = ["Dates", "How to plan", "Details"];

  const ErrorBox = () =>
    error ? (
      <p role="alert" className="mt-5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {error}
      </p>
    ) : null;

  return (
    <main id="main" tabIndex={-1} className="focus:outline-none mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link to="/dashboard" className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> All trips
      </Link>
      <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Plan a new trip</h1>
      <p className="mt-1 text-slate-600">Start from scratch, or let AI draft a day-by-day plan for you.</p>

      <ol className="mt-6 flex items-center gap-2 text-sm" aria-label="Progress">
        {stages.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                i < stage ? "bg-teal-600 text-white" : i === stage ? "bg-ink text-white dark:bg-brand-600" : "bg-slate-200 text-slate-500"
              }`}
              aria-current={i === stage ? "step" : undefined}
            >
              {i < stage ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={i === stage ? "font-medium text-slate-900" : "text-slate-500"}>{label}</span>
            {i < stages.length - 1 && <span className="mx-1 h-px w-6 bg-slate-300 sm:w-10" />}
          </li>
        ))}
      </ol>

      <div className="mt-6 rounded-2xl bg-surface p-6 shadow-card ring-1 ring-slate-200 sm:p-8">
        {!datesEntered && (
          <section>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <Calendar className="h-5 w-5 text-slate-400" /> When are you going?
            </h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="trip-arrival">Start date</Label>
                <input id="trip-arrival" type="date" name="arrival" value={manualDates.arrival} onChange={handleManualDateChange} className={inputClasses} required />
              </div>
              <div>
                <Label htmlFor="trip-departure">End date</Label>
                <input id="trip-departure" type="date" name="departure" value={manualDates.departure} onChange={handleManualDateChange} className={inputClasses} required />
              </div>
            </div>
            {tripLength && (
              <p className="mt-4 text-sm text-slate-600">
                That's a <span className="font-semibold text-slate-900">{tripLength}-night</span> trip.
              </p>
            )}
            <ErrorBox />
            <div className="mt-6 flex justify-end">
              <Button onClick={handleStartPlanning}>
                Continue <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </section>
        )}

        {datesEntered && !creationMethod && (
          <section>
            <h2 className="text-lg font-semibold text-slate-900">How do you want to plan it?</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {[
                {
                  key: "ai",
                  icon: Bot,
                  title: "Plan with AI",
                  body: "Describe the trip in a sentence and Mio drafts a day-by-day itinerary you can edit.",
                  tag: "Recommended",
                },
                {
                  key: "manual",
                  icon: Edit3,
                  title: "Plan it myself",
                  body: "Name the trip, invite friends, and add events as you go.",
                },
              ].map(({ key, icon: Icon, title, body, tag }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectCreationMethod(key)}
                  className="group flex flex-col items-start rounded-xl p-5 text-left ring-1 ring-slate-200 transition hover:bg-slate-50 hover:ring-brand-400"
                >
                  <span className="flex w-full items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-accent">
                      <Icon className="h-5 w-5" />
                    </span>
                    {tag && <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700">{tag}</span>}
                  </span>
                  <span className="mt-4 font-semibold text-slate-900">{title}</span>
                  <span className="mt-1 text-sm text-slate-600">{body}</span>
                </button>
              ))}
            </div>
            <div className="mt-6">
              <Button variant="ghost" size="sm" onClick={() => setDatesEntered(false)}>
                <ArrowLeft className="h-4 w-4" /> Change dates
              </Button>
            </div>
          </section>
        )}

        {datesEntered && creationMethod === "manual" && (
          <section>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Step {manualCurrentStep + 1} of {manualSteps.length}
            </p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">{manualSteps[manualCurrentStep].title}</h2>
            <p className="text-sm text-slate-600">{manualSteps[manualCurrentStep].description}</p>
            <div className="mt-5">{renderManualStepContent()}</div>
            <ErrorBox />
            <div className="mt-8 flex justify-between gap-2">
              <Button
                variant="ghost"
                onClick={() => (manualCurrentStep === 0 ? setCreationMethod(null) : handleManualPrevious())}
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              {manualCurrentStep < manualSteps.length - 1 ? (
                <Button onClick={handleManualNext}>
                  Next <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button onClick={() => handleFinalTripSubmission()} disabled={isTripCreating}>
                  <Plus className="h-4 w-4" /> {isTripCreating ? "Creating…" : "Create trip"}
                </Button>
              )}
            </div>
          </section>
        )}
      </div>

    </main>
  );
}
