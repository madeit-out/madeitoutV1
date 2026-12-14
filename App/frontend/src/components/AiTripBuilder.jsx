import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { addDays, format, parseISO } from "date-fns";
import {
  ArrowLeft, Calendar, Car, Hotel, MapPin, PartyPopper, Plane, Plus, RotateCcw,
  Save, Sparkles, Trash2, UtensilsCrossed, Wallet,
} from "lucide-react";
import { AiAPI } from "../adapters/apiAdapter";
import { useUser } from "../context/UserContext";
import Button from "./ui/Button";
import { inputClasses } from "./ui/Field";

const EXAMPLES = [
  "4 days in Lisbon, mid budget",
  "Long weekend in Mexico City for foodies",
  "A week in Tokyo during cherry blossom season",
  "3 days of hiking near Banff on a budget",
];

const TYPES = {
  activity: { icon: PartyPopper, label: "Activity", tone: "bg-brand-50 text-brand-700" },
  food: { icon: UtensilsCrossed, label: "Food", tone: "bg-amber-50 text-amber-700" },
  lodging: { icon: Hotel, label: "Lodging", tone: "bg-violet-50 text-violet-700" },
  transport: { icon: Car, label: "Transport", tone: "bg-teal-50 text-teal-700" },
  flight: { icon: Plane, label: "Flight", tone: "bg-sky-50 text-sky-700" },
};

const LOADING_LINES = [
  "Reading your request…",
  "Picking neighborhoods worth staying in…",
  "Finding places to eat…",
  "Spacing out the days so nobody gets tired…",
  "Estimating costs…",
];

const isoDay = (d) => format(d, "yyyy-MM-dd");
const money = (n) => `$${Math.round(Number(n || 0)).toLocaleString()}`;

let keySeq = 0;
const withKeys = (draft) => ({
  ...draft,
  days: draft.days.map((day) => ({
    ...day,
    key: `d${keySeq++}`,
    events: day.events.map((e) => ({ ...e, key: `e${keySeq++}` })),
  })),
});

// Dates always follow the start date, so adding or removing a day stays consistent.
const redate = (draft, startDate = draft.start_date) => {
  const start = parseISO(startDate);
  const days = draft.days.map((day, i) => ({ ...day, date: isoDay(addDays(start, i)) }));
  return {
    ...draft,
    days,
    start_date: startDate,
    end_date: days.length ? days[days.length - 1].date : startDate,
  };
};

const stripKeys = (draft) => ({
  ...draft,
  days: draft.days.map(({ key: _k, events, ...day }) => ({
    ...day,
    events: events.map(({ key: _e, ...e }) => e),
  })),
});

function PromptStep({ prompt, setPrompt, startDate, setStartDate, onSubmit, loading, error }) {
  const promptId = useId();
  const dateId = useId();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="rounded-2xl bg-surface p-6 shadow-card ring-1 ring-slate-200 sm:p-8"
    >
      <label htmlFor={promptId} className="text-lg font-semibold text-slate-900">
        Where do you want to go?
      </label>
      <p className="mt-1 text-sm text-slate-600">
        Say how long, where, and what you're into. Mio drafts every day, and you can change anything before saving.
      </p>
      <textarea
        id={promptId}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSubmit();
        }}
        rows={3}
        maxLength={500}
        disabled={loading}
        placeholder="e.g. 4 days in Lisbon, mid budget, love food and viewpoints"
        className={`${inputClasses} mt-4 resize-none text-base`}
      />
      <div className="mt-3 flex flex-wrap gap-2" aria-label="Examples">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            disabled={loading}
            onClick={() => setPrompt(ex)}
            className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-brand-50 hover:text-brand-700 disabled:opacity-50"
          >
            {ex}
          </button>
        ))}
      </div>
      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="sm:w-52">
          <label htmlFor={dateId} className="mb-1.5 block text-sm font-medium text-slate-700">
            Start date
          </label>
          <input
            id={dateId}
            type="date"
            value={startDate}
            min={isoDay(new Date())}
            onChange={(e) => setStartDate(e.target.value)}
            disabled={loading}
            className={inputClasses}
            required
          />
        </div>
        <Button type="submit" size="lg" disabled={loading || prompt.trim().length < 3}>
          <Sparkles className="h-4 w-4" /> {loading ? "Drafting…" : "Draft my trip"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}

function LoadingState() {
  const [line, setLine] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setLine((l) => (l + 1) % LOADING_LINES.length), 2200);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="mt-6 rounded-2xl bg-surface p-6 shadow-card ring-1 ring-slate-200 sm:p-8" aria-busy="true">
      <p className="flex items-center gap-2 text-sm font-medium text-slate-700" role="status">
        <Sparkles className="h-4 w-4 animate-pulse text-brand-500" /> {LOADING_LINES[line]}
      </p>
      <div className="mt-6 space-y-6">
        {[0, 1].map((i) => (
          <div key={i} className="animate-pulse space-y-3">
            <div className="h-4 w-40 rounded bg-slate-200" />
            {[0, 1, 2].map((j) => (
              <div key={j} className="h-12 rounded-lg bg-slate-100" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const smallInput =
  "block w-full rounded-md border-0 bg-transparent px-2 py-1.5 text-sm text-slate-900 ring-1 ring-inset ring-transparent hover:ring-slate-200 focus:bg-surface focus:ring-2 focus:ring-brand-500 focus:outline-none placeholder:text-slate-500";

function EventEditor({ event, onChange, onRemove }) {
  const { icon: Icon, tone } = TYPES[event.type] || TYPES.activity;
  const set = (field) => (e) => onChange({ ...event, [field]: e.target.value });
  const chip =
    "rounded-md border-0 bg-slate-50 py-1 text-xs text-slate-700 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-500 focus:outline-none";
  return (
    <li className="flex gap-3 rounded-xl p-3 ring-1 ring-slate-200">
      <span className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`} aria-hidden="true">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <input aria-label="Event title" value={event.title} onChange={set("title")} className={`${smallInput} font-medium`} placeholder="What's happening" />
        <div className="flex items-center gap-1 pl-2">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
          <input aria-label="Location" value={event.location} onChange={set("location")} className={`${smallInput} text-slate-600`} placeholder="Where" />
        </div>
        {event.notes ? <p className="px-2 pt-1 text-xs text-slate-500">{event.notes}</p> : null}
        <div className="mt-2 flex flex-wrap items-center gap-2 px-2">
          <span className="flex items-center gap-1">
            <input type="time" aria-label="Start time" value={event.start_time} onChange={set("start_time")} className={`${chip} px-2 tabular-nums`} />
            <span className="text-xs text-slate-500">to</span>
            <input type="time" aria-label="End time" value={event.end_time} onChange={set("end_time")} className={`${chip} px-2 tabular-nums`} />
          </span>
          <select aria-label="Type" value={event.type} onChange={set("type")} className={`${chip} pl-2 pr-7`}>
            {Object.entries(TYPES).map(([value, { label }]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-xs text-slate-500">
            $
            <input
              type="number"
              min="0"
              aria-label="Cost per person"
              value={event.cost ?? ""}
              onChange={(e) => onChange({ ...event, cost: e.target.value === "" ? null : Number(e.target.value) })}
              className={`${chip} w-20 px-2`}
              placeholder="0"
            />
          </label>
        </div>
      </div>
      <button type="button" onClick={onRemove} aria-label={`Remove ${event.title || "event"}`} className="self-start rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600">
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
}

function ReviewStep({ draft, setDraft, onRestart, onSave, saving, error }) {
  const titleId = useId();
  const destId = useId();
  const budgetId = useId();
  const startId = useId();

  const total = useMemo(
    () => draft.days.reduce((sum, d) => sum + d.events.reduce((s, e) => s + (Number(e.cost) || 0), 0), 0),
    [draft]
  );

  const update = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const updateDay = (i, fn) => setDraft((d) => ({ ...d, days: d.days.map((day, j) => (j === i ? fn(day) : day)) }));
  const addDay = () =>
    setDraft((d) => redate({ ...d, days: [...d.days, { key: `d${keySeq++}`, theme: "Free day", events: [] }] }));
  const removeDay = (i) => setDraft((d) => redate({ ...d, days: d.days.filter((_, j) => j !== i) }));
  const addEvent = (i) =>
    updateDay(i, (day) => ({
      ...day,
      events: [
        ...day.events,
        { key: `e${keySeq++}`, title: "", location: "", start_time: "12:00", end_time: "13:00", type: "activity", cost: null, notes: "" },
      ],
    }));

  const canSave = draft.title.trim() && draft.destination.trim() && draft.days.length > 0 && !saving;

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-2xl bg-surface p-6 shadow-card ring-1 ring-slate-200 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700">
            <Sparkles className="h-3.5 w-3.5" /> Drafted by Mio
          </p>
          <Button variant="ghost" size="sm" onClick={onRestart}>
            <RotateCcw className="h-4 w-4" /> Start over
          </Button>
        </div>
        <label htmlFor={titleId} className="sr-only">Trip name</label>
        <input
          id={titleId}
          value={draft.title}
          onChange={(e) => update({ title: e.target.value })}
          className="mt-3 block w-full rounded-md border-0 px-0 text-2xl font-bold tracking-tight text-slate-900 focus:ring-2 focus:ring-brand-500 focus:outline-none sm:text-3xl"
        />
        {draft.summary && <p className="mt-2 text-slate-600">{draft.summary}</p>}
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor={destId} className="mb-1.5 block text-sm font-medium text-slate-700">Destination</label>
            <input id={destId} value={draft.destination} onChange={(e) => update({ destination: e.target.value })} className={inputClasses} />
          </div>
          <div>
            <label htmlFor={startId} className="mb-1.5 block text-sm font-medium text-slate-700">Start date</label>
            <input id={startId} type="date" value={draft.start_date} onChange={(e) => e.target.value && setDraft((d) => redate(d, e.target.value))} className={inputClasses} />
          </div>
          <div>
            <label htmlFor={budgetId} className="mb-1.5 block text-sm font-medium text-slate-700">Budget per person</label>
            <input id={budgetId} type="number" min="0" value={draft.budget ?? ""} onChange={(e) => update({ budget: e.target.value === "" ? null : Number(e.target.value) })} className={inputClasses} />
          </div>
        </div>
        <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <dt className="sr-only">Dates</dt>
            <dd>
              {format(parseISO(draft.start_date), "MMM d")} – {format(parseISO(draft.end_date), "MMM d, yyyy")} · {draft.days.length} {draft.days.length === 1 ? "day" : "days"}
            </dd>
          </div>
          <div className="flex items-center gap-1.5">
            <Wallet className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <dt className="sr-only">Planned spend</dt>
            <dd>{money(total)} planned per person</dd>
          </div>
        </dl>
      </section>

      {draft.days.map((day, i) => (
        <section key={day.key} className="rounded-2xl bg-surface p-5 shadow-card ring-1 ring-slate-200 sm:p-6" aria-label={`Day ${i + 1}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Day {i + 1} · {format(parseISO(day.date), "EEE, MMM d")}
              </p>
              <input
                aria-label={`Day ${i + 1} theme`}
                value={day.theme}
                onChange={(e) => updateDay(i, (d) => ({ ...d, theme: e.target.value }))}
                placeholder="Theme for the day"
                className={`${smallInput} -ml-2 mt-0.5 text-base font-semibold`}
              />
            </div>
            {draft.days.length > 1 && (
              <Button variant="ghost" size="sm" onClick={() => removeDay(i)} aria-label={`Remove day ${i + 1}`}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
          <ul className="mt-4 space-y-2">
            {day.events.map((event, j) => (
              <EventEditor
                key={event.key}
                event={event}
                onChange={(next) => updateDay(i, (d) => ({ ...d, events: d.events.map((e, k) => (k === j ? next : e)) }))}
                onRemove={() => updateDay(i, (d) => ({ ...d, events: d.events.filter((_, k) => k !== j) }))}
              />
            ))}
          </ul>
          {day.events.length === 0 && <p className="mt-2 text-sm text-slate-500">Nothing planned yet.</p>}
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => addEvent(i)}>
            <Plus className="h-4 w-4" /> Add a stop
          </Button>
        </section>
      ))}

      <div className="sticky bottom-0 -mx-4 border-t border-slate-200 bg-slate-50/95 px-4 py-4 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:bg-surface sm:px-6 sm:shadow-pop">
        {error && (
          <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}
        <div className="flex items-center justify-between gap-2">
          <Button variant="secondary" onClick={addDay} disabled={draft.days.length >= 14}>
            <Plus className="h-4 w-4" /> Add a day
          </Button>
          <Button size="lg" onClick={onSave} disabled={!canSave}>
            <Save className="h-4 w-4" /> {saving ? "Saving…" : "Save trip"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function AiTripBuilder() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshTrips } = useUser() || {};
  const topRef = useRef(null);

  const [prompt, setPrompt] = useState(location.state?.prompt || "");
  const [startDate, setStartDate] = useState(location.state?.startDate || isoDay(addDays(new Date(), 14)));
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const generate = async () => {
    if (loading || prompt.trim().length < 3) return;
    setError("");
    setLoading(true);
    try {
      const { draft: fresh } = await AiAPI.draftTrip(prompt.trim(), startDate);
      setDraft(withKeys(fresh));
      topRef.current?.scrollIntoView?.({ behavior: "smooth" });
    } catch (err) {
      setError(err.message || "Mio couldn't draft that trip. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    setError("");
    setSaving(true);
    try {
      const { trip } = await AiAPI.saveDraft(stripKeys(draft));
      await refreshTrips?.();
      navigate(`/trips/${trip._id}/itinerary`);
    } catch (err) {
      setError(err.message || "Couldn't save the trip. Try again.");
      setSaving(false);
    }
  };

  return (
    <main id="main" tabIndex={-1} ref={topRef} className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <Link to="/dashboard" className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> All trips
      </Link>
      <h1 className="mt-4 flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
        Plan with AI
      </h1>
      <p className="mt-1 text-slate-600">Describe a trip in a sentence. Get a full day-by-day plan you can edit.</p>

      <div className="mt-6">
        {draft ? (
          <ReviewStep
            draft={draft}
            setDraft={setDraft}
            onRestart={() => {
              setDraft(null);
              setError("");
            }}
            onSave={save}
            saving={saving}
            error={error}
          />
        ) : (
          <>
            <PromptStep
              prompt={prompt}
              setPrompt={setPrompt}
              startDate={startDate}
              setStartDate={setStartDate}
              onSubmit={generate}
              loading={loading}
              error={error}
            />
            {loading && <LoadingState />}
          </>
        )}
      </div>
      <p className="mt-6 text-center text-xs text-slate-500">
        Powered by Google Gemini. AI plans can be wrong about hours and prices, so double-check before you book.
      </p>
    </main>
  );
}
