import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { TripAPI, EventAPI, AiAPI } from "../adapters/apiAdapter";
import { format, parseISO, differenceInDays } from "date-fns";
import { Calendar, Sparkles, Send, CheckCircle, MapPin, Users, DollarSign, Bot, Edit3, ArrowRight, ArrowLeft, Plus, Check } from "lucide-react";
import { Link } from "react-router-dom";
import Button from "./ui/Button";
import { inputClasses } from "./ui/Field";
import { useUser } from "../context/UserContext";

export default function CreateTrip() {
  const navigate = useNavigate();
  const { refreshTrips } = useUser();

  // AI Chat states
  const [chatHistory, setChatHistory] = useState([]);
  const [currentInput, setCurrentInput] = useState("");
  const [collectedTripData, setCollectedTripData] = useState({
    title: "",
    destination: "",
    arrival: "",
    departure: "",
    interests: "",
    memberUsernames: "", // CHANGED from memberEmails
    aiGeneratedItinerary: null,
    budget: null,
  });
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [isWaitingForAI, setIsWaitingForAI] = useState(false);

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

  const chatContainerRef = useRef(null);


  const questionsSequence = [
    {
      key: "title",
      prompt: "Hello! I'm Mio, your Trip Planning AI. What's the title of your next adventure?",
    },
    {
      key: "destination",
      prompt: "Great! Where are you heading for your trip?",
    },
    {
      key: "interests",
      prompt: "What kind of activities or interests do you have in mind for this trip? (e.g., 'hiking, museums, food tours')",
    },
    {
      key: "memberUsernames", // CHANGED key
      prompt: "Who else is joining you? Please provide their usernames, comma-separated (e.g., user1, user2).", // CHANGED prompt
    },
    {
      key: "budget",
      prompt: "What's the estimated budget for this trip? (optional, e.g., '1500')",
    },
    {
      key: "final_generation",
      prompt: "Okay, I have all the details! I'm generating a full itinerary for you now. This might take a moment...",
    },
  ];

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

  useEffect(() => {
    if (chatHistory.length === 0 && !isWaitingForAI && datesEntered && creationMethod === 'ai') {
      askAIForNextQuestion(questionsSequence[0].prompt);
    }
  }, [datesEntered, creationMethod]);

  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [chatHistory]);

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
    setCollectedTripData((prev) => ({
      ...prev,
      arrival: manualDates.arrival,
      departure: manualDates.departure,
    }));
    // Set manual form dates as well
    setManualFormData(prev => ({
      ...prev,
      arrival: manualDates.arrival,
      departure: manualDates.departure,
    }));
  };

  const selectCreationMethod = (method) => {
    setCreationMethod(method);
    if (method === 'ai') {
      askAIForNextQuestion(questionsSequence[0].prompt);
    }
  };

  // AI-related functions. The Gemini call itself now happens server-side
  // (POST /api/ai/itinerary) so the API key never ships in the frontend
  // bundle — this just calls our own backend and keeps the same
  // signature/return value the rest of the component expects.
  const callGeminiAPI = async (prompt, history = []) => {
    setIsWaitingForAI(true);
    setError("");

    try {
      const result = await AiAPI.generateItinerary(prompt, history);

      if (
        result.candidates &&
        result.candidates.length > 0 &&
        result.candidates[0].content?.parts?.length > 0
      ) {
        return result.candidates[0].content.parts[0].text;
      } else {
        throw new Error("AI service returned an unexpected response structure.");
      }
    } catch (err) {
      console.error("Error calling AI service:", err);
      setError(err.message || "Failed to communicate with AI. Please try again.");
      return null;
    } finally {
      setIsWaitingForAI(false);
    }
  };

  const askAIForNextQuestion = (prompt) => {
    setChatHistory((prev) => [...prev, { role: "model", text: prompt }]);
  };

  const processUserResponse = async (e) => {
    if (e) e.preventDefault();
    if (isWaitingForAI || (!currentInput.trim() && currentQuestionIndex !== 4 && currentQuestionIndex !== 5)) {
      return;
    }
    setError("");

    const userResponse = currentInput.trim();
    setChatHistory((prev) => [...prev, { role: "user", text: userResponse }]);
    setCurrentInput("");

    const currentKey = questionsSequence[currentQuestionIndex].key;
    let newCollectedData = { ...collectedTripData };
    let shouldAdvance = true;

    if (currentKey === "budget") {
      const budgetValue = parseFloat(userResponse);
      if (!isNaN(budgetValue)) {
        newCollectedData.budget = budgetValue;
      } else if (userResponse.toLowerCase() !== "skip" && userResponse !== "") {
        setError("Please enter a valid number for the budget or type 'skip'.");
        askAIForNextQuestion(questionsSequence[currentQuestionIndex].prompt);
        shouldAdvance = false;
      }
    } else if (currentKey === "final_generation") {
      shouldAdvance = false;
    } else {
      newCollectedData[currentKey] = userResponse;
    }

    if (shouldAdvance) {
      setCollectedTripData(newCollectedData);
      const nextQuestionIdx = currentQuestionIndex + 1;
      if (nextQuestionIdx < questionsSequence.length) {
        const nextQuestion = questionsSequence[nextQuestionIdx];
        if (nextQuestion.key === "final_generation") {
          setChatHistory((prev) => [...prev, { role: "model", text: nextQuestion.prompt }]);
          generateFinalItinerary(newCollectedData);
        } else {
          askAIForNextQuestion(nextQuestion.prompt);
        }
        setCurrentQuestionIndex(nextQuestionIdx);
      }
    }
  };

  const generateFinalItinerary = async (data) => {
    setIsWaitingForAI(true);

    const tripDuration = differenceInDays(parseISO(data.departure), parseISO(data.arrival)) + 1;

    const finalPrompt = `Based on the following trip details, generate a ${tripDuration}-day itinerary in structured JSON format suitable for a travel app.
    Trip Title: ${data.title}
    Destination: ${data.destination}
    Arrival: ${data.arrival}
    Departure: ${data.departure}
    Interests: ${data.interests || "None specified"}
    Budget: ${data.budget ? `$${data.budget}` : "Not specified"}
    
    The JSON should be an array of objects, where each object represents a day. Each day object must have a 'date' (YYYY-MM-DD) and an 'events' array. Each event object must have a 'title', 'location', 'start_time' (HH:MM), and 'end_time' (HH:MM). Ensure the start_time is always before the end_time for an event. For arrival and departure days, only include events that fall within the trip's date range. Ensure the final number of days in the itinerary matches the trip duration.
    
    Example JSON structure:
    [
      {
        "date": "2025-08-01",
        "events": [
          { "title": "Check into Hotel", "location": "Hotel Name", "start_time": "14:00", "end_time": "15:00" },
          { "title": "Explore Local Market", "location": "Market Square", "start_time": "16:00", "end_time": "18:00" }
        ]
      }
    ]
    `;

    const generatedText = await callGeminiAPI(finalPrompt, chatHistory);
    if (generatedText) {
      try {
        const generatedItinerary = JSON.parse(generatedText.replace(/```json|```/g, "").trim());
        setCollectedTripData((prev) => ({
          ...prev,
          aiGeneratedItinerary: generatedItinerary,
        }));
        setChatHistory((prev) => [
          ...prev,
          {
            role: "model",
            text: "I've generated a full itinerary draft for your trip! You can now review the details before creating your trip.",
          },
        ]);
      } catch (e) {
        console.error("Failed to parse AI-generated JSON:", e);
        setError("I'm sorry, I couldn't generate a valid itinerary. Please try again.");
        setChatHistory((prev) => [
          ...prev,
          {
            role: "model",
            text: "I'm sorry, I couldn't generate a valid itinerary. Please try again.",
          },
        ]);
      }
    } else {
      setError("I couldn't generate an itinerary. Please try again.");
    }
    setIsWaitingForAI(false);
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

  const handleFinalTripSubmission = async (isManual = false) => {
    setIsTripCreating(true);
    setError("");
  
    let tripData;
    if (isManual) {
      if (!validateManualStep(manualCurrentStep)) {
        setIsTripCreating(false);
        return;
      }
      
      tripData = {
        title: manualFormData.title.trim(),
        destination: manualFormData.destination.trim(),
        arrival: manualDates.arrival,
        departure: manualDates.departure,
        memberUsernames: manualFormData.memberUsernames // CHANGED from memberEmails
          ? manualFormData.memberUsernames.split(",").map(username => username.trim()).filter(username => username) // CHANGED split logic
          : [],
        budget: manualFormData.budget ? parseFloat(manualFormData.budget) : null,
      };
    } else {
      // AI trip data
      if (
        !collectedTripData.title ||
        !collectedTripData.destination ||
        !collectedTripData.arrival ||
        !collectedTripData.departure
      ) {
        setError("Missing essential trip details. Please ensure all previous steps were completed.");
        setIsTripCreating(false);
        return;
      }
      
      tripData = {
        title: collectedTripData.title,
        destination: collectedTripData.destination,
        arrival: collectedTripData.arrival,
        departure: collectedTripData.departure,
        memberUsernames: collectedTripData.memberUsernames // CHANGED from memberEmails
          ? collectedTripData.memberUsernames.split(",").map((username) => username.trim()) // CHANGED split logic
          : [],
        budget: collectedTripData.budget,
      };
    }

    try {
      const { trip: newTrip } = await TripAPI.createTrip(tripData);

      // Only create AI-generated events for AI trips
      if (!isManual && collectedTripData.aiGeneratedItinerary) {
        for (const day of collectedTripData.aiGeneratedItinerary) {
          for (const event of day.events) {
            const startTimeISO = `${day.date}T${event.start_time}:00.000Z`;
            const endTimeISO = `${day.date}T${event.end_time}:00.000Z`;

            await EventAPI.createEvent(newTrip._id, {
              title: event.title,
              location: event.location,
              start_time: startTimeISO,
              end_time: endTimeISO,
            });
          }
        }
      }
      
      await refreshTrips(); 
      navigate(`/trips/${newTrip._id}/itinerary`);
    } catch (err) {
      console.error("Trip creation failed:", err);
      setError(err.message || "Failed to create trip. Please try again.");
    } finally {
      setIsTripCreating(false);
    }
  };



  const isAIReadyForSubmission = collectedTripData.aiGeneratedItinerary !== null;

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
                  body: "Answer a few questions and Mio drafts a day-by-day itinerary you can edit.",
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

        {datesEntered && creationMethod === "ai" && (
          <section className="flex flex-col">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-accent">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="font-semibold text-slate-900">Mio, your trip assistant</p>
                <p className="text-xs text-slate-500">Powered by Google Gemini</p>
              </div>
            </div>
            <div ref={chatContainerRef} className="mt-4 h-[50vh] space-y-3 overflow-y-auto pr-1" aria-live="polite">
              {chatHistory.map((msg, index) => (
                <div key={index} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      msg.role === "user" ? "rounded-br-sm bg-brand-600 text-white" : "rounded-bl-sm bg-slate-100 text-slate-800"
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))}
              {isWaitingForAI && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm bg-slate-100 px-4 py-3" aria-label="Mio is typing">
                    {[0, 150, 300].map((d) => (
                      <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${d}ms` }} />
                    ))}
                  </div>
                </div>
              )}
            </div>
            <ErrorBox />
            <form
              className="mt-4 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                processUserResponse();
              }}
            >
              <input
                type="text"
                value={currentInput}
                onChange={(e) => setCurrentInput(e.target.value)}
                className={inputClasses}
                placeholder={isAIReadyForSubmission ? "Your itinerary is ready below" : "Type your answer…"}
                disabled={isWaitingForAI || isAIReadyForSubmission}
                aria-label="Your answer"
              />
              <Button type="submit" size="icon" disabled={isWaitingForAI || isAIReadyForSubmission || !currentInput.trim()} aria-label="Send">
                <Send className="h-4 w-4" />
              </Button>
            </form>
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
                <Button onClick={() => handleFinalTripSubmission(true)} disabled={isTripCreating}>
                  <Plus className="h-4 w-4" /> {isTripCreating ? "Creating…" : "Create trip"}
                </Button>
              )}
            </div>
          </section>
        )}
      </div>

      {isAIReadyForSubmission && (
        <section className="mt-6 rounded-2xl bg-surface p-6 shadow-card ring-1 ring-slate-200 sm:p-8">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <CheckCircle className="h-5 w-5 text-teal-600" /> Review your trip
          </h2>
          <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {[
              ["Trip", collectedTripData.title],
              ["Destination", collectedTripData.destination],
              ["Dates", `${collectedTripData.arrival} to ${collectedTripData.departure}`],
              ["Interests", collectedTripData.interests || "Not specified"],
              ["Friends", collectedTripData.memberUsernames || "Just you"],
              ["Budget", collectedTripData.budget ? `$${collectedTripData.budget.toLocaleString()}` : "Not specified"],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-3 border-b border-slate-100 pb-2">
                <dt className="w-24 shrink-0 text-slate-500">{k}</dt>
                <dd className="font-medium text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-8 font-semibold text-slate-900">Draft itinerary</h3>
          <div className="mt-3 max-h-96 space-y-5 overflow-y-auto pr-1">
            {collectedTripData.aiGeneratedItinerary &&
              collectedTripData.aiGeneratedItinerary.map((day, index) => (
                <div key={index}>
                  <p className="text-sm">
                    <span className="font-semibold text-accent">Day {index + 1}</span>{" "}
                    <span className="font-medium text-slate-900">{format(parseISO(day.date), "EEEE, MMMM d")}</span>
                  </p>
                  <ul className="mt-2 space-y-2 border-l-2 border-slate-200 pl-4">
                    {day.events.map((event, eventIndex) => (
                      <li key={eventIndex} className="text-sm">
                        <p className="font-medium text-slate-900">{event.title}</p>
                        <p className="text-slate-500">
                          {event.start_time} – {event.end_time}
                          {event.location && ` · ${event.location}`}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
          <Button size="lg" className="mt-6 w-full" onClick={() => handleFinalTripSubmission(false)} disabled={isTripCreating || isWaitingForAI}>
            <CheckCircle className="h-5 w-5" /> {isTripCreating ? "Creating your trip…" : "Create trip with this itinerary"}
          </Button>
        </section>
      )}
    </main>
  );
}
