import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { addDays, format, parseISO } from "date-fns";
import {
  ArrowLeft, ArrowRight, BedDouble, Check, FlaskConical, Hotel, Info, MapPin, Plane, Plus, Search, Star,
} from "lucide-react";
import { TravelAPI } from "../../adapters/apiAdapter";
import { useUser } from "../../context/UserContext";
import Button from "../ui/Button";
import { inputClasses } from "../ui/Field";
import { coverGradient } from "../ui/destination";
import { AIRPORTS, airportCity, airportForDestination, toAirportCode } from "./airports";
import { formatDuration, formatMoney } from "./format";

const isoDay = (d) => format(d, "yyyy-MM-dd");
const today = () => isoDay(new Date());

const time = (iso) => format(parseISO(iso), "HH:mm");
const dayLabel = (iso) => format(parseISO(iso), "EEE, MMM d");
const stopsLabel = (n) => (n === 0 ? "Nonstop" : `${n} stop${n > 1 ? "s" : ""}`);

// A trip date, unless it's in the past (old demo trips), then the fallback.
const futureOr = (value, fallback) => {
  const day = (value || "").slice(0, 10);
  return day && day >= today() ? day : fallback;
};

const SOURCE_NOTES = {
  demo: {
    tone: "bg-amber-50 text-amber-800 ring-amber-200",
    icon: FlaskConical,
    text: "Sample results. Live search isn't connected on this server yet, so these fares and hotels are made up for the demo.",
  },
  duffel: {
    tone: "bg-sky-50 text-sky-800 ring-sky-200",
    icon: Info,
    text: "Live results from Duffel's test environment. Fares are realistic but nothing here can be booked.",
  },
  liteapi: {
    tone: "bg-sky-50 text-sky-800 ring-sky-200",
    icon: Info,
    text: "Live hotel rates from the LiteAPI sandbox. Nothing here can be booked.",
  },
};

function SourceNote({ source }) {
  const note = SOURCE_NOTES[source];
  if (!note) return null;
  const Icon = note.icon;
  return (
    <p className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ring-1 ring-inset ${note.tone}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      {note.text}
    </p>
  );
}

function Label({ htmlFor, children }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-slate-700">
      {children}
    </label>
  );
}

function FlightForm({ values, setValues, onSubmit, loading }) {
  const id = useId();
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="grid grid-cols-2 gap-4 lg:grid-cols-6"
      aria-label="Search flights"
    >
      <datalist id={`${id}-airports`}>
        {AIRPORTS.map((a) => (
          <option key={a.code} value={a.code}>{`${a.city}, ${a.country}`}</option>
        ))}
      </datalist>
      <div className="col-span-2 sm:col-span-1 lg:col-span-2">
        <Label htmlFor={`${id}-from`}>From</Label>
        <input id={`${id}-from`} list={`${id}-airports`} value={values.origin} onChange={set("origin")}
          placeholder="Airport code, e.g. JFK" autoComplete="off" required maxLength={40} className={inputClasses} />
      </div>
      <div className="col-span-2 sm:col-span-1 lg:col-span-2">
        <Label htmlFor={`${id}-to`}>To</Label>
        <input id={`${id}-to`} list={`${id}-airports`} value={values.destination} onChange={set("destination")}
          placeholder="Airport code, e.g. LIS" autoComplete="off" required maxLength={40} className={inputClasses} />
      </div>
      <div>
        <Label htmlFor={`${id}-adults`}>Travelers</Label>
        <select id={`${id}-adults`} value={values.adults} onChange={set("adults")} className={inputClasses}>
          {Array.from({ length: 9 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>{n} adult{n > 1 ? "s" : ""}</option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor={`${id}-cabin`}>Cabin</Label>
        <select id={`${id}-cabin`} value={values.cabin_class} onChange={set("cabin_class")} className={inputClasses}>
          <option value="economy">Economy</option>
          <option value="premium_economy">Premium economy</option>
          <option value="business">Business</option>
          <option value="first">First</option>
        </select>
      </div>
      <div className="lg:col-span-2">
        <Label htmlFor={`${id}-depart`}>Depart</Label>
        <input id={`${id}-depart`} type="date" min={today()} value={values.departure_date} onChange={set("departure_date")}
          required className={inputClasses} />
      </div>
      <div className="lg:col-span-2">
        <Label htmlFor={`${id}-return`}>Return <span className="font-normal text-slate-500">(optional)</span></Label>
        <input id={`${id}-return`} type="date" min={values.departure_date || today()} value={values.return_date}
          onChange={set("return_date")} className={inputClasses} />
      </div>
      <div className="col-span-2 flex items-end">
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          <Search className="h-4 w-4" /> {loading ? "Searching…" : "Search flights"}
        </Button>
      </div>
    </form>
  );
}

function HotelForm({ values, setValues, onSubmit, loading }) {
  const id = useId();
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="grid grid-cols-2 gap-4 lg:grid-cols-6"
      aria-label="Search hotels"
    >
      <div className="col-span-2 lg:col-span-3">
        <Label htmlFor={`${id}-dest`}>Destination</Label>
        <input id={`${id}-dest`} value={values.destination} onChange={set("destination")}
          placeholder="City, e.g. Lisbon, Portugal" required maxLength={120} className={inputClasses} />
      </div>
      <div className="col-span-2 lg:col-span-1">
        <Label htmlFor={`${id}-guests`}>Guests</Label>
        <select id={`${id}-guests`} value={values.adults} onChange={set("adults")} className={inputClasses}>
          {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>{n} adult{n > 1 ? "s" : ""}</option>
          ))}
        </select>
      </div>
      <div className="lg:col-span-1">
        <Label htmlFor={`${id}-in`}>Check-in</Label>
        <input id={`${id}-in`} type="date" min={today()} value={values.checkin} onChange={set("checkin")}
          required className={inputClasses} />
      </div>
      <div className="lg:col-span-1">
        <Label htmlFor={`${id}-out`}>Check-out</Label>
        <input id={`${id}-out`} type="date" min={values.checkin || today()} value={values.checkout}
          onChange={set("checkout")} required className={inputClasses} />
      </div>
      <div className="col-span-2 flex items-end lg:col-span-6 lg:justify-end">
        <Button type="submit" size="lg" className="w-full lg:w-auto" disabled={loading}>
          <Search className="h-4 w-4" /> {loading ? "Searching…" : "Search hotels"}
        </Button>
      </div>
    </form>
  );
}

function AddButton({ added, adding, disabled, onClick, label }) {
  if (added) {
    return (
      <span className="inline-flex h-10 items-center gap-1.5 px-2 text-sm font-semibold text-emerald-700">
        <Check className="h-4 w-4" aria-hidden="true" /> Added
      </span>
    );
  }
  return (
    <Button variant="secondary" onClick={onClick} disabled={disabled || adding} aria-label={label}>
      <Plus className="h-4 w-4" /> {adding ? "Adding…" : "Add to trip"}
    </Button>
  );
}

function AirlineMark({ offer }) {
  if (offer.logo_url) {
    return <img src={offer.logo_url} alt="" className="h-10 w-10 rounded-lg bg-white object-contain p-1 ring-1 ring-slate-200" />;
  }
  return (
    <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-50 text-sm font-bold text-sky-700">
      {offer.airline_code || <Plane className="h-4 w-4" />}
    </span>
  );
}

function FlightCard({ offer, addProps }) {
  const first = offer.slices[0];
  const route = `${first.origin.code} to ${first.destination.code}`;
  return (
    <li className="rounded-2xl bg-surface p-4 shadow-card ring-1 ring-slate-200 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3 sm:w-48">
          <AirlineMark offer={offer} />
          <div className="min-w-0">
            <p className="font-semibold leading-tight text-slate-900">{offer.airline}</p>
            <p className="text-xs text-slate-500">{offer.slices.length > 1 ? "Round trip" : "One way"}</p>
          </div>
        </div>
        <div className="flex-1 space-y-3">
          {offer.slices.map((s, i) => (
            <div key={i} className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
              <div className="text-left">
                <p className="text-lg font-semibold tabular-nums text-slate-900">{time(s.departing_at)}</p>
                <p className="text-xs text-slate-500">
                  <abbr title={s.origin.city || airportCity(s.origin.code) || s.origin.code} className="no-underline">{s.origin.code}</abbr>
                  {" · "}{dayLabel(s.departing_at)}
                </p>
              </div>
              <div className="flex flex-col items-center text-xs text-slate-500">
                <span>{formatDuration(s.duration_minutes)}</span>
                <span className="my-1 h-px w-full bg-slate-200" aria-hidden="true" />
                <span className={s.stops === 0 ? "text-emerald-700" : ""}>{stopsLabel(s.stops)}</span>
              </div>
              <div className="text-right">
                <p className="text-lg font-semibold tabular-nums text-slate-900">{time(s.arriving_at)}</p>
                <p className="text-xs text-slate-500">
                  <abbr title={s.destination.city || airportCity(s.destination.code) || s.destination.code} className="no-underline">{s.destination.code}</abbr>
                  {" · "}{s.flight_numbers.join(", ")}
                </p>
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3 sm:w-40 sm:flex-col sm:items-end sm:border-0 sm:pt-0">
          <p className="text-xl font-bold text-slate-900">
            {formatMoney(offer.price.amount, offer.price.currency)}
            <span className="block text-right text-xs font-normal text-slate-500">total</span>
          </p>
          <AddButton {...addProps} label={`Add ${offer.airline} flight ${route} to trip`} />
        </div>
      </div>
    </li>
  );
}

function HotelCard({ hotel, addProps }) {
  const perNight = hotel.nights ? hotel.price.amount / hotel.nights : hotel.price.amount;
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl bg-surface shadow-card ring-1 ring-slate-200 sm:flex-row">
      {hotel.photo_url ? (
        <img src={hotel.photo_url} alt="" loading="lazy" className="h-40 w-full object-cover sm:h-auto sm:w-48" />
      ) : (
        <div className={`${coverGradient(hotel.name)} flex h-28 w-full items-center justify-center sm:h-auto sm:w-48`} aria-hidden="true">
          <Hotel className="h-8 w-8 text-white/90" />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-slate-900">{hotel.name}</h3>
          {hotel.address && (
            <p className="mt-1 flex items-center gap-1 text-sm text-slate-600">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> <span className="truncate">{hotel.address}</span>
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {hotel.rating != null && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                <Star className="h-3 w-3" aria-hidden="true" /> {hotel.rating} <span className="sr-only">guest rating</span>
              </span>
            )}
            {hotel.room && (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 font-medium text-violet-700">
                <BedDouble className="h-3 w-3" aria-hidden="true" /> {hotel.room}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
          <p className="text-xl font-bold text-slate-900">
            {formatMoney(hotel.price.amount, hotel.price.currency)}
            <span className="block text-right text-xs font-normal text-slate-500">
              {hotel.nights} night{hotel.nights > 1 ? "s" : ""} · {formatMoney(perNight, hotel.price.currency)}/night
            </span>
          </p>
          <AddButton {...addProps} label={`Add ${hotel.name} to trip`} />
        </div>
      </div>
    </li>
  );
}

function ResultsSkeleton() {
  return (
    <ul className="space-y-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <li key={i} className="h-28 animate-pulse rounded-2xl bg-surface ring-1 ring-slate-200" />
      ))}
    </ul>
  );
}

export default function TravelSearch() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "hotels" ? "hotels" : "flights";
  const { trips = [] } = useUser();
  const [tripId, setTripId] = useState(params.get("trip") || "");
  const trip = useMemo(() => trips.find((t) => t._id === tripId), [trips, tripId]);
  const tripSelectId = useId();

  const [flightForm, setFlightForm] = useState({
    origin: "", destination: "", departure_date: isoDay(addDays(new Date(), 21)),
    return_date: isoDay(addDays(new Date(), 28)), adults: "1", cabin_class: "economy",
  });
  const [hotelForm, setHotelForm] = useState({
    destination: "", checkin: isoDay(addDays(new Date(), 21)), checkout: isoDay(addDays(new Date(), 24)), adults: "2",
  });
  const [results, setResults] = useState({ flights: null, hotels: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState("");
  const [added, setAdded] = useState({});
  const [notice, setNotice] = useState("");
  const resultsRef = useRef(null);

  // Prefill both forms from the chosen trip.
  useEffect(() => {
    if (!trip) return;
    const start = futureOr(trip.arrival, isoDay(addDays(new Date(), 21)));
    const endFallback = isoDay(addDays(parseISO(start), 3));
    let end = futureOr(trip.departure, endFallback);
    if (end <= start) end = endFallback;
    setFlightForm((f) => ({
      ...f,
      destination: airportForDestination(trip.destination) || f.destination,
      departure_date: start,
      return_date: end,
    }));
    setHotelForm((h) => ({ ...h, destination: trip.destination || h.destination, checkin: start, checkout: end }));
  }, [trip]);

  const switchTab = (next) => {
    const p = new URLSearchParams(params);
    p.set("tab", next);
    setParams(p, { replace: true });
    setError("");
    setNotice("");
  };

  const chooseTrip = (id) => {
    setTripId(id);
    const p = new URLSearchParams(params);
    if (id) p.set("trip", id);
    else p.delete("trip");
    setParams(p, { replace: true });
  };

  const search = async () => {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      let data;
      if (tab === "flights") {
        const origin = toAirportCode(flightForm.origin);
        const destination = toAirportCode(flightForm.destination);
        if (!origin || !destination) {
          throw new Error("Use 3-letter airport codes, like JFK or LIS.");
        }
        data = await TravelAPI.searchFlights({
          ...flightForm,
          origin,
          destination,
          return_date: flightForm.return_date || undefined,
        });
        // Demo fares only carry airport codes; fill in city names we know.
        const withCity = (p) => ({ ...p, city: p.city || airportCity(p.code) });
        data = {
          ...data,
          offers: data.offers.map((o) => ({
            ...o,
            slices: o.slices.map((s) => ({ ...s, origin: withCity(s.origin), destination: withCity(s.destination) })),
          })),
        };
      } else {
        data = await TravelAPI.searchHotels(hotelForm);
      }
      setResults((r) => ({ ...r, [tab]: data }));
      requestAnimationFrame(() => resultsRef.current?.focus());
    } catch (err) {
      setError(err.message || "Search failed. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const addToTrip = async (kind, item, source, query) => {
    if (!tripId) return;
    const key = `${kind}:${item.id}`;
    setAdding(key);
    setError("");
    try {
      const payload = kind === "hotel" ? { ...item, checkin: query.checkin, checkout: query.checkout } : item;
      const { events } = await TravelAPI.addToTrip(tripId, kind, payload, source);
      setAdded((a) => ({ ...a, [`${tripId}:${key}`]: true }));
      setNotice(`Added ${events.length} event${events.length > 1 ? "s" : ""} to ${trip?.title || "your trip"}.`);
    } catch (err) {
      setError(err.message || "Couldn't add that to your trip.");
    } finally {
      setAdding("");
    }
  };

  const current = results[tab];
  const items = current ? (tab === "flights" ? current.offers : current.hotels) : [];
  const addPropsFor = (kind, item) => {
    const key = `${kind}:${item.id}`;
    return {
      added: !!added[`${tripId}:${key}`],
      adding: adding === key,
      disabled: !tripId,
      onClick: () => addToTrip(kind, item, current.source, current.query),
    };
  };

  const tabClass = (active) =>
    `inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
      active ? "bg-surface text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900"
    }`;

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-8 focus:outline-none sm:px-6 sm:py-10">
      <Link
        to={trip ? `/trips/${trip._id}/itinerary` : "/dashboard"}
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" /> {trip ? `Back to ${trip.title}` : "All trips"}
      </Link>
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Flights & hotels</h1>
          <p className="mt-1 text-slate-600">Compare options, then add the one you like straight into a trip's itinerary.</p>
        </div>
        <div className="sm:w-64">
          <Label htmlFor={tripSelectId}>Add results to</Label>
          <select id={tripSelectId} value={tripId} onChange={(e) => chooseTrip(e.target.value)} className={inputClasses}>
            <option value="">Choose a trip…</option>
            {trips.map((t) => (
              <option key={t._id} value={t._id}>{t.title}</option>
            ))}
          </select>
        </div>
      </div>

      <div role="tablist" aria-label="Search type" className="mt-6 inline-flex gap-1 rounded-xl bg-slate-100 p-1">
        <button type="button" role="tab" id="tab-flights" aria-controls="panel-search" aria-selected={tab === "flights"}
          onClick={() => switchTab("flights")} className={tabClass(tab === "flights")}>
          <Plane className="h-4 w-4" aria-hidden="true" /> Flights
        </button>
        <button type="button" role="tab" id="tab-hotels" aria-controls="panel-search" aria-selected={tab === "hotels"}
          onClick={() => switchTab("hotels")} className={tabClass(tab === "hotels")}>
          <Hotel className="h-4 w-4" aria-hidden="true" /> Hotels
        </button>
      </div>

      <section id="panel-search" role="tabpanel" aria-labelledby={`tab-${tab}`}
        className="mt-4 rounded-2xl bg-surface p-5 shadow-card ring-1 ring-slate-200 sm:p-6">
        {tab === "flights" ? (
          <FlightForm values={flightForm} setValues={setFlightForm} onSubmit={search} loading={loading} />
        ) : (
          <HotelForm values={hotelForm} setValues={setHotelForm} onSubmit={search} loading={loading} />
        )}
      </section>

      <div aria-live="polite" className="mt-4 space-y-3 empty:hidden">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {notice && (
          <p className="flex flex-wrap items-center gap-x-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            <Check className="h-4 w-4" aria-hidden="true" /> {notice}
            {trip && (
              <Link to={`/trips/${trip._id}/itinerary`} className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
                View itinerary <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </p>
        )}
      </div>

      <section aria-labelledby="results-heading" className="mt-6">
        {loading ? (
          <ResultsSkeleton />
        ) : current ? (
          <>
            <div className="mb-3 flex flex-col gap-3">
              <h2 id="results-heading" ref={resultsRef} tabIndex={-1} className="text-lg font-semibold text-slate-900 focus:outline-none">
                {items.length
                  ? `${items.length} ${tab === "flights" ? "flight" : "hotel"}${items.length > 1 ? "s" : ""} found`
                  : `No ${tab} found`}
              </h2>
              <SourceNote source={current.source} />
              {!tripId && items.length > 0 && (
                <p className="text-sm text-slate-600">Choose a trip above to add a result to its itinerary.</p>
              )}
            </div>
            {items.length === 0 ? (
              <p className="rounded-2xl border-2 border-dashed border-slate-300 px-6 py-10 text-center text-slate-600">
                Try different dates or a nearby {tab === "flights" ? "airport" : "city"}.
              </p>
            ) : (
              <ul className="space-y-3">
                {tab === "flights"
                  ? items.map((o) => <FlightCard key={o.id} offer={o} addProps={addPropsFor("flight", o)} />)
                  : items.map((h) => <HotelCard key={h.id} hotel={h} addProps={addPropsFor("hotel", h)} />)}
              </ul>
            )}
          </>
        ) : (
          <h2 id="results-heading" className="sr-only">Results</h2>
        )}
      </section>
    </main>
  );
}
