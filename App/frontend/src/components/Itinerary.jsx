import { useState, useEffect, useMemo, lazy, Suspense } from "react";
import { Dialog, DialogPanel, DialogTitle, Tab, TabGroup, TabList, TabPanel, TabPanels } from "@headlessui/react";
import { format, parseISO, differenceInCalendarDays } from "date-fns";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, Calendar, Plus, UserPlus, MapPin, Clock, Trash2, Pencil, Plane, Hotel, Car,
  UtensilsCrossed, PartyPopper, MessageSquare, X, Wallet, ListChecks, Lightbulb, Receipt, CalendarDays,
} from "lucide-react";
import { EventAPI, GroupAPI, TripAPI } from "../adapters/apiAdapter";
import { watchTrip } from "../adapters/socketAdapters";
import { useUser } from "../context/UserContext";
import ProposalsPanel from "./group/ProposalsPanel";
import ExpensesPanel from "./group/ExpensesPanel";
import { formatCents } from "./group/format";
import CreateEventModal from "./CreateEventModal";
import InviteUserModal from "./InviteUserModal";
import TripChatModal from "./TripChatModal";
import Button from "./ui/Button";
import { AvatarStack } from "./ui/Avatar";
import { coverGradient } from "./ui/destination";
import usePageTitle from "../hooks/usePageTitle";

// Leaflet is only needed on this page, so it loads in its own chunk.
const TripMap = lazy(() => import("./map/TripMap"));

const TYPES = {
  flight: { icon: Plane, label: "Flight", tone: "bg-sky-50 text-sky-700 ring-sky-200" },
  lodging: { icon: Hotel, label: "Lodging", tone: "bg-violet-50 text-violet-700 ring-violet-200" },
  activity: { icon: PartyPopper, label: "Activity", tone: "bg-brand-50 text-brand-700 ring-brand-200" },
  transport: { icon: Car, label: "Transport", tone: "bg-teal-50 text-teal-700 ring-teal-100" },
  food: { icon: UtensilsCrossed, label: "Food", tone: "bg-amber-50 text-amber-700 ring-amber-200" },
};
const typeFor = (t) => TYPES[t?.toLowerCase()] || { icon: Calendar, label: "Event", tone: "bg-slate-50 text-slate-700 ring-slate-200" };

const money = (n) => `$${Number(n || 0).toLocaleString()}`;
const timeOf = (iso) => (iso ? format(parseISO(iso), "h:mm a") : "");

// Tabs on the trip page; the URL keeps the open one (?tab=ideas) for sharing.
const TABS = ["itinerary", "ideas", "expenses"];

function EventRow({ event, onOpen }) {
  const { icon: Icon, tone } = typeFor(event.type);
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(event)}
        className="flex w-full items-start gap-4 rounded-xl bg-surface p-4 text-left shadow-card ring-1 ring-slate-200 transition hover:ring-slate-300 hover:shadow-pop"
      >
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${tone}`}>
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-slate-900">{event.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              {timeOf(event.start_time)}
              {event.end_time && ` – ${timeOf(event.end_time)}`}
            </span>
            {event.location && (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="truncate">{event.location}</span>
              </span>
            )}
          </span>
        </span>
        {event.cost ? <span className="shrink-0 text-sm font-medium text-slate-700">{money(event.cost)}</span> : null}
      </button>
    </li>
  );
}

function EventDialog({ event, onClose, onEdit, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setConfirming(false);
    setError("");
  }, [event]);
  if (!event) return null;
  const { icon: Icon, label, tone } = typeFor(event.type);

  const handleDelete = async () => {
    try {
      await onDelete(event._id);
    } catch (err) {
      setError(err.message || "Couldn't delete this event.");
    }
  };

  const rows = [
    ["When", `${format(parseISO(event.start_time), "EEE, MMM d · h:mm a")}${event.end_time ? ` – ${timeOf(event.end_time)}` : ""}`],
    ["Where", event.location],
    ["Cost", event.cost ? money(event.cost) : null],
    ["Status", event.status ? event.status.charAt(0).toUpperCase() + event.status.slice(1) : null],
    ["Notes", event.notes],
  ].filter(([, v]) => v);

  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-ink/40" aria-hidden="true" />
      <div className="fixed inset-0 flex items-end justify-center p-4 sm:items-center">
        <DialogPanel className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-pop">
          <div className="flex items-start gap-3">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${tone}`}>
              <Icon className="h-5 w-5" />
            </span>
            <div className="flex-1">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
              <DialogTitle className="text-lg font-semibold text-slate-900">{event.title}</DialogTitle>
            </div>
            <button onClick={onClose} className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>
          <dl className="mt-5 divide-y divide-slate-100 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex gap-4 py-2.5">
                <dt className="w-16 shrink-0 text-slate-500">{k}</dt>
                <dd className="text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <div className="mt-6 flex justify-between gap-2">
            {confirming ? (
              <div className="flex items-center gap-2">
                <Button variant="danger" size="sm" onClick={handleDelete}>Yes, delete</Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>Keep it</Button>
              </div>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setConfirming(true)} className="text-red-600 hover:bg-red-50 hover:text-red-700">
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => onEdit(event)}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
}

export default function Itinerary() {
  const { tripId } = useParams();
  const [trip, setTrip] = useState(null);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState({ type: null, data: null });
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [proposals, setProposals] = useState(null);
  const [expenses, setExpenses] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useUser() || {};
  const tabIndex = Math.max(0, TABS.indexOf(searchParams.get("tab")));
  const selectTab = (i) =>
    setSearchParams(i === 0 ? {} : { tab: TABS[i] }, { replace: true });
  usePageTitle(trip?.title || "Trip itinerary");

  const fetchProposals = () =>
    GroupAPI.getProposals(tripId).then(setProposals).catch((err) => console.error("Failed to load ideas:", err));
  const fetchExpenses = () =>
    GroupAPI.getExpenses(tripId).then(setExpenses).catch((err) => console.error("Failed to load expenses:", err));

  const fetchEvents = async () => {
    if (!tripId) return;
    try {
      const eventData = await EventAPI.getTripEvents(tripId);
      setEvents(Array.isArray(eventData) ? eventData : []);
    } catch (err) {
      console.error("Failed to load events:", err);
      setEvents([]);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      TripAPI.getTrip(tripId).then((t) => !cancelled && setTrip(t)).catch(() => {}),
      fetchEvents(),
    ]).finally(() => !cancelled && setLoading(false));
    fetchProposals();
    fetchExpenses();
    // Other members' changes arrive live, so everyone sees the same plan.
    const stop = watchTrip(tripId, (kind) => {
      if (kind === "events") fetchEvents();
      if (kind === "proposals") fetchProposals();
      if (kind === "expenses") fetchExpenses();
    });
    return () => {
      cancelled = true;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId]);

  const onEventSaved = () => {
    setModal({ type: null });
    fetchEvents();
  };

  const handleDelete = async (eventId) => {
    await EventAPI.deleteEvent(eventId);
    setModal({ type: null });
    fetchEvents();
    fetchProposals(); // an idea that became this event goes back to the vote
  };

  const days = useMemo(() => {
    const grouped = {};
    events.forEach((event) => {
      if (!event.start_time) return;
      const date = event.start_time.split("T")[0];
      (grouped[date] ||= []).push(event);
    });
    return Object.keys(grouped)
      .sort()
      .map((date) => ({
        date,
        events: grouped[date].sort((a, b) => new Date(a.start_time) - new Date(b.start_time)),
      }));
  }, [events]);

  // Refresh the map when a stop is added, moved or rescheduled.
  const mapKey = events.map((e) => `${e._id}|${e.location}|${e.start_time}`).join(",");

  const spent = events.reduce((sum, e) => sum + (Number(e.cost) || 0), 0);
  const budget = Number(trip?.budget) || 0;
  const tripDays =
    trip?.arrival && trip?.departure
      ? differenceInCalendarDays(parseISO(trip.departure), parseISO(trip.arrival)) + 1
      : days.length;
  const dayNumber = (date) =>
    trip?.arrival ? differenceInCalendarDays(parseISO(date), parseISO(trip.arrival)) + 1 : null;

  const members = (trip?.members_info || []).map((m) => m.username);
  const openIdeas = (proposals?.proposals || []).filter((p) => p.status === "open").length;
  const myBalance = expenses?.my_balance_cents || 0;
  const expenseHint = myBalance > 0
    ? `you're owed ${formatCents(myBalance)}`
    : myBalance < 0 ? `you owe ${formatCents(myBalance)}` : null;

  const sharedActions = (
    <>
      <Button variant="secondary" onClick={() => setIsChatOpen(true)}>
        <MessageSquare className="h-4 w-4" aria-hidden="true" /><span className="sr-only sm:not-sr-only">Chat</span>
      </Button>
      <Button variant="secondary" onClick={() => setModal({ type: "invite" })}>
        <UserPlus className="h-4 w-4" aria-hidden="true" /><span className="sr-only sm:not-sr-only">Invite</span>
      </Button>
    </>
  );

  return (
    <main id="main" tabIndex={-1} className="focus:outline-none pb-16">
      <section className={`${coverGradient(trip?.destination || "")} relative`}>
        <div className="absolute inset-0 bg-gradient-to-t from-ink/50 to-ink/0" />
        <div className="relative mx-auto max-w-4xl px-4 pb-6 pt-6 sm:px-6 sm:pt-8">
          <Link to="/dashboard" className="inline-flex items-center gap-1 text-sm font-medium text-white/90 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> All trips
          </Link>
          <div className="mt-10 flex flex-col gap-4 sm:mt-16 sm:flex-row sm:items-end sm:justify-between">
            <div className="text-white">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{trip?.title || (loading ? " " : "Trip itinerary")}</h1>
              {trip && (
                <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-white/90">
                  {trip.destination && (
                    <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" />{trip.destination}</span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-4 w-4" />
                    {format(parseISO(trip.arrival), "MMM d")} – {format(parseISO(trip.departure), "MMM d, yyyy")}
                  </span>
                </p>
              )}
            </div>
            {members.length > 0 && <AvatarStack names={members} max={5} size="md" />}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <TabGroup selectedIndex={tabIndex} onChange={selectTab}>
        <TabList aria-label="Trip sections" className="-mx-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 sm:mx-0 sm:px-0">
          {[
            { label: "Itinerary", icon: CalendarDays, count: events.length || null },
            { label: "Ideas", icon: Lightbulb, count: openIdeas || null, hint: openIdeas ? `${openIdeas} open` : null },
            { label: "Expenses", icon: Receipt, count: null, hint: expenseHint },
          ].map(({ label, icon: Icon, count, hint }) => (
            <Tab
              key={label}
              className="group relative -mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 border-transparent px-3 py-3 text-sm font-semibold text-slate-600 outline-none hover:text-slate-900 data-[selected]:border-brand-600 data-[selected]:text-slate-900 data-[focus]:ring-2 data-[focus]:ring-inset data-[focus]:ring-brand-500"
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
              {count ? (
                <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-xs font-medium tabular-nums text-slate-600 group-data-[selected]:bg-brand-50 group-data-[selected]:text-brand-700">
                  {count}
                </span>
              ) : null}
              {hint && <span className="sr-only">, {hint}</span>}
            </Tab>
          ))}
        </TabList>
        <TabPanels>
        <TabPanel>
        <div className="flex flex-wrap gap-2 py-4">
          <Button onClick={() => setModal({ type: "create" })}>
            <Plus className="h-4 w-4" /> Add event
          </Button>
          {sharedActions}
          <Button variant="secondary" to={`/travel?trip=${tripId}`}>
            <Plane className="h-4 w-4" /> Flights & hotels
          </Button>
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-surface p-4 shadow-card ring-1 ring-slate-200">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500"><Calendar className="h-3.5 w-3.5" /> Days</dt>
            <dd className="mt-1 text-xl font-semibold text-slate-900">{tripDays || "–"}</dd>
          </div>
          <div className="rounded-xl bg-surface p-4 shadow-card ring-1 ring-slate-200">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500"><ListChecks className="h-3.5 w-3.5" /> Events</dt>
            <dd className="mt-1 text-xl font-semibold text-slate-900">{events.length}</dd>
          </div>
          <div className="col-span-2 rounded-xl bg-surface p-4 shadow-card ring-1 ring-slate-200 sm:col-span-1">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500"><Wallet className="h-3.5 w-3.5" /> Planned spend</dt>
            <dd className="mt-1 text-xl font-semibold text-slate-900">
              {money(spent)}
              {budget > 0 && <span className="text-sm font-normal text-slate-500"> / {money(budget)}</span>}
              {budget > 0 && (
                <div role="progressbar" aria-label="Planned spend versus budget" aria-valuemin={0} aria-valuemax={budget} aria-valuenow={Math.min(spent, budget)} className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${spent > budget ? "bg-red-500" : "bg-teal-500"}`}
                    style={{ width: `${Math.min(100, (spent / budget) * 100)}%` }}
                  />
                </div>
              )}
            </dd>
          </div>
        </dl>

        {!loading && events.some((e) => e.location) && (
          <Suspense fallback={<div className="mt-6 h-80 animate-pulse rounded-xl bg-white ring-1 ring-slate-200 sm:h-[29rem]" />}>
            <TripMap tripId={tripId} arrival={trip?.arrival} refreshKey={mapKey} />
          </Suspense>
        )}

        {days.length > 1 && (
          <nav aria-label="Jump to day" className="sticky top-16 z-10 -mx-4 mt-6 overflow-x-auto bg-canvas/95 px-4 py-2 backdrop-blur sm:mx-0 sm:px-0">
            <ul className="flex gap-2">
              {days.map(({ date }) => (
                <li key={date}>
                  <a href={`#day-${date}`} className="block whitespace-nowrap rounded-full bg-surface px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:ring-slate-300">
                    {dayNumber(date) ? `Day ${dayNumber(date)}` : format(parseISO(date), "MMM d")}
                    <span className="ml-1.5 text-slate-500">{format(parseISO(date), "EEE")}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}

        {loading ? (
          <div className="mt-8 space-y-3" aria-label="Loading itinerary">
            {[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-surface ring-1 ring-slate-200" />)}
          </div>
        ) : days.length === 0 ? (
          <div className="mt-8 flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-300 bg-surface px-6 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-accent"><Calendar className="h-6 w-6" /></span>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">Nothing planned yet</h2>
            <p className="mt-1 max-w-sm text-slate-600">Add flights, stays and plans so everyone on the trip can see them.</p>
            <Button className="mt-6" onClick={() => setModal({ type: "create" })}><Plus className="h-4 w-4" /> Add the first event</Button>
          </div>
        ) : (
          <div className="mt-6 space-y-10">
            {days.map(({ date, events: dayEvents }) => (
              <section key={date} id={`day-${date}`} className="scroll-mt-32">
                <h2 className="flex items-baseline gap-3">
                  {dayNumber(date) && <span className="text-sm font-semibold text-accent">Day {dayNumber(date)}</span>}
                  <span className="text-lg font-semibold text-slate-900">{format(parseISO(date), "EEEE, MMMM d")}</span>
                </h2>
                <ul className="mt-3 space-y-3">
                  {dayEvents.map((event) => (
                    <EventRow key={event._id} event={event} onOpen={(e) => setModal({ type: "view", data: e })} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        </TabPanel>
        <TabPanel>
          <ProposalsPanel
            tripId={tripId}
            trip={trip}
            me={user?._id}
            data={proposals}
            onData={setProposals}
            onEventsChanged={fetchEvents}
            onShowItinerary={() => selectTab(0)}
            actions={sharedActions}
          />
        </TabPanel>
        <TabPanel>
          <ExpensesPanel tripId={tripId} trip={trip} data={expenses} onData={setExpenses} actions={sharedActions} />
        </TabPanel>
        </TabPanels>
        </TabGroup>
      </div>

      {modal.type === "view" && (
        <EventDialog
          event={modal.data}
          onClose={() => setModal({ type: null })}
          onEdit={(e) => setModal({ type: "edit", data: e })}
          onDelete={handleDelete}
        />
      )}
      <CreateEventModal
        isOpen={modal.type === "create" || modal.type === "edit"}
        onClose={() => setModal({ type: null })}
        tripId={tripId}
        onEventSaved={onEventSaved}
        eventToEdit={modal.type === "edit" ? modal.data : null}
      />
      <InviteUserModal isOpen={modal.type === "invite"} onClose={() => setModal({ type: null })} tripId={tripId} />
      <TripChatModal isOpen={isChatOpen} onClose={() => setIsChatOpen(false)} tripId={tripId} />
    </main>
  );
}
