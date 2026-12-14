import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, MapPin, Pencil, Plus, RefreshCw, Wallet, Plane, Sparkles } from "lucide-react";
import { useUser } from "../context/UserContext";
import EditTripModal from "./EditTripModal";
import Button from "./ui/Button";
import { AvatarStack } from "./ui/Avatar";
import { coverGradient, cityName } from "./ui/destination";

const DAY_MS = 1000 * 60 * 60 * 24;

// Trip dates are stored as plain YYYY-MM-DD strings; read them as local dates
// so a trip doesn't shift a day in timezones west of UTC.
function parseDay(value) {
  if (!value) return null;
  const [y, m, d] = value.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatRange(arrival, departure) {
  const a = parseDay(arrival);
  const d = parseDay(departure);
  if (!a || !d) return "";
  const opts = { month: "short", day: "numeric" };
  const sameYear = a.getFullYear() === d.getFullYear();
  return `${a.toLocaleDateString("en-US", opts)} – ${d.toLocaleDateString("en-US", {
    ...opts,
    year: sameYear && a.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  })}`;
}

function statusFor(trip, today) {
  const a = parseDay(trip.arrival);
  const d = parseDay(trip.departure);
  if (a > today) {
    const days = Math.round((a - today) / DAY_MS);
    return { group: "upcoming", label: days === 1 ? "Tomorrow" : `In ${days} days`, tone: "bg-white/90 text-ink" };
  }
  if (d < today) return { group: "past", label: "Completed", tone: "bg-ink/60 text-white" };
  return { group: "active", label: "Happening now", tone: "bg-emerald-300 text-emerald-950" };
}

function TripCard({ trip, status, canEdit, onEdit }) {
  const members = (trip.members_info || []).map((m) => m.username);
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-xl bg-surface shadow-card ring-1 ring-slate-200 transition hover:shadow-pop hover:ring-slate-300">
      <div className={`relative h-36 ${trip.cover_image_url ? "bg-slate-200" : coverGradient(trip.destination || trip.title)}`}>
        {trip.cover_image_url ? (
          <img src={trip.cover_image_url} alt="" className="h-full w-full object-cover" />
        ) : (
          <span aria-hidden="true" className="absolute bottom-3 left-4 text-3xl font-bold tracking-tight text-white/90 drop-shadow-sm">
            {cityName(trip.destination) || trip.title}
          </span>
        )}
        <span className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-xs font-semibold shadow-sm ${status.tone}`}>
          {status.label}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-semibold text-slate-900">
          <Link to={`/trips/${trip._id}/itinerary`} className="after:absolute after:inset-0 focus:outline-none">
            {trip.title}
          </Link>
        </h3>
        <dl className="mt-2 space-y-1 text-sm text-slate-600">
          {trip.destination && (
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <dt className="sr-only">Destination</dt>
              <dd className="truncate">{trip.destination}</dd>
            </div>
          )}
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-slate-400" aria-hidden="true" />
            <dt className="sr-only">Dates</dt>
            <dd>{formatRange(trip.arrival, trip.departure)}</dd>
          </div>
          {trip.budget ? (
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <dt className="sr-only">Budget</dt>
              <dd>${Number(trip.budget).toLocaleString()} budget</dd>
            </div>
          ) : null}
        </dl>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
          <AvatarStack names={members} />
          {canEdit && (
            <button
              type="button"
              onClick={() => onEdit(trip)}
              className="relative z-10 inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              aria-label={`Edit ${trip.title}`}
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

function TripSection({ title, trips, today, user, onEdit }) {
  if (!trips.length) return null;
  return (
    <section className="mt-10">
      <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
        {title} <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-700">{trips.length}</span>
      </h2>
      <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {trips.map((trip) => (
          <TripCard
            key={trip._id}
            trip={trip}
            status={statusFor(trip, today)}
            canEdit={user && trip.created_by === user._id}
            onEdit={onEdit}
          />
        ))}
      </ul>
    </section>
  );
}

function SkeletonGrid() {
  return (
    <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading trips">
      {[0, 1, 2].map((i) => (
        <li key={i} className="h-72 animate-pulse rounded-xl bg-surface ring-1 ring-slate-200">
          <div className="h-36 rounded-t-xl bg-slate-200" />
          <div className="space-y-3 p-4">
            <div className="h-4 w-2/3 rounded bg-slate-200" />
            <div className="h-3 w-1/2 rounded bg-slate-100" />
            <div className="h-3 w-1/3 rounded bg-slate-100" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard() {
  const { user, loadingUser, trips, loadingTrips, refreshTrips } = useUser();
  const [selectedTrip, setSelectedTrip] = useState(null);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const sortByStart = (a, b) => parseDay(a.arrival) - parseDay(b.arrival);
  const grouped = { active: [], upcoming: [], past: [] };
  trips.forEach((t) => grouped[statusFor(t, today).group].push(t));
  grouped.active.sort(sortByStart);
  grouped.upcoming.sort(sortByStart);
  grouped.past.sort((a, b) => sortByStart(b, a));

  const loading = loadingUser || loadingTrips;
  const firstName = user?.username ? user.username.charAt(0).toUpperCase() + user.username.slice(1) : "";

  return (
    <>
      <main id="main" tabIndex={-1} className="focus:outline-none mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {firstName ? `Welcome back, ${firstName}` : "Your trips"}
            </h1>
            <p className="mt-1 text-slate-600">
              {trips.length
                ? `${grouped.active.length} happening now, ${grouped.upcoming.length} coming up.`
                : "Plan something worth leaving the group chat for."}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="icon" onClick={refreshTrips} aria-label="Refresh trips" disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loadingTrips ? "animate-spin" : ""}`} />
            </Button>
            <Button to="/plan-with-ai" variant="secondary">
              <Sparkles className="h-4 w-4 text-brand-600" /> Plan with AI
            </Button>
            <Button to="/create-trip">
              <Plus className="h-4 w-4" /> New trip
            </Button>
          </div>
        </div>

        {loading ? (
          <SkeletonGrid />
        ) : trips.length === 0 ? (
          <div className="mt-10 flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-300 bg-surface px-6 py-16 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-accent">
              <Plane className="h-6 w-6" />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">No trips yet</h2>
            <p className="mt-1 max-w-sm text-slate-600">
              Create your first trip, then invite friends to plan it with you.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Button to="/plan-with-ai">
                <Sparkles className="h-4 w-4" /> Plan with AI
              </Button>
              <Button to="/create-trip" variant="secondary">
                <Plus className="h-4 w-4" /> Start from scratch
              </Button>
            </div>
          </div>
        ) : (
          <>
            <TripSection title="Current and upcoming" trips={[...grouped.active, ...grouped.upcoming]} today={today} user={user} onEdit={setSelectedTrip} />
            <TripSection title="Past trips" trips={grouped.past} today={today} user={user} onEdit={setSelectedTrip} />
          </>
        )}
      </main>

      <EditTripModal
        isOpen={!!selectedTrip}
        onClose={() => setSelectedTrip(null)}
        onTripUpdated={async () => {
          setSelectedTrip(null);
          await refreshTrips();
        }}
        trip={selectedTrip}
      />
    </>
  );
}
