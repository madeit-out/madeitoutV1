import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { format, parseISO } from "date-fns";
import { MapPinOff } from "lucide-react";
import { TripAPI } from "../../adapters/apiAdapter";
import { boundsOf, groupStopsByDay } from "./mapData";
import { useTheme } from "../../context/ThemeContext";

// CARTO's basemaps over OpenStreetMap data: free, keyless, and quiet
// enough that the trip's own pins and routes stand out. Dark mode gets the dark set.
const tileUrl = (dark) => `https://{s}.basemaps.cartocdn.com/${dark ? "dark_all" : "light_all"}/{z}/{x}/{y}{r}.png`;
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

const RETRY_MS = 1500;
const MAX_RETRIES = 10;

function pinIcon(number, color) {
  return L.divIcon({
    className: "trip-map-pin",
    html: `<span style="background:${color}">${number}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

// Built from DOM nodes, not an HTML string, because titles are user text.
function popupContent(stop, dayLabel) {
  const root = document.createElement("div");
  root.className = "trip-map-popup";
  const title = document.createElement("p");
  title.className = "trip-map-popup-title";
  title.textContent = stop.title;
  const meta = document.createElement("p");
  meta.className = "trip-map-popup-meta";
  const when = stop.start_time ? `${dayLabel} · ${format(parseISO(stop.start_time), "h:mm a")}` : dayLabel;
  meta.textContent = `${when} · ${stop.location}`;
  root.append(title, meta);
  return root;
}

export default function TripMap({ tripId, arrival, refreshKey }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [activeDay, setActiveDay] = useState("all");
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const tilesRef = useRef(null);
  const dark = useTheme()?.resolved === "dark";
  const darkRef = useRef(dark);
  darkRef.current = dark;

  // Load stops. The server looks up a few new places per request, so keep
  // asking while some are still pending.
  useEffect(() => {
    let cancelled = false;
    let timer;
    let tries = 0;
    const load = async () => {
      try {
        const res = await TripAPI.getTripMap(tripId);
        if (cancelled) return;
        setData(res);
        setError(false);
        if (res.pending > 0 && tries++ < MAX_RETRIES) timer = setTimeout(load, RETRY_MS);
      } catch {
        if (!cancelled) setError(true);
      }
    };
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tripId, refreshKey]);

  const days = useMemo(() => groupStopsByDay(data?.stops, arrival), [data, arrival]);
  const visibleDays = useMemo(
    () => (activeDay === "all" ? days : days.filter((d) => d.date === activeDay)),
    [days, activeDay],
  );

  useEffect(() => {
    if (activeDay !== "all" && !days.some((d) => d.date === activeDay)) setActiveDay("all");
  }, [days, activeDay]);

  // Create the map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      scrollWheelZoom: false, // don't hijack page scrolling
      dragging: !L.Browser.mobile, // one finger scrolls the page; pinch still zooms
      zoomSnap: 0.5,
      attributionControl: true,
    });
    tilesRef.current = L.tileLayer(tileUrl(darkRef.current), { attribution: ATTRIBUTION, maxZoom: 19, subdomains: "abcd" }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    map.setView([20, 0], 2);
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Follow the theme without rebuilding the map.
  useEffect(() => {
    tilesRef.current?.setUrl(tileUrl(dark));
  }, [dark]);

  // Draw pins and routes for the selected day(s).
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer || !data) return;
    layer.clearLayers();

    visibleDays.forEach(({ label, color, stops }) => {
      if (stops.length > 1) {
        L.polyline(boundsOf(stops), { color, weight: 3, opacity: 0.75, dashArray: "6 6" }).addTo(layer);
      }
      stops.forEach((stop) => {
        L.marker([stop.lat, stop.lng], {
          icon: pinIcon(stop.number, color),
          title: stop.title,
          alt: `${stop.number}. ${stop.title}`,
          keyboard: true,
          riseOnHover: true,
        })
          .bindPopup(popupContent(stop, label))
          .addTo(layer);
      });
    });

    const points = visibleDays.flatMap((d) => boundsOf(d.stops));
    if (points.length > 1) {
      map.fitBounds(points, { paddingTopLeft: [40, 40], paddingBottomRight: [40, 52], maxZoom: 15 });
    } else if (points.length === 1) {
      map.setView(points[0], 14);
    } else if (data.center) {
      map.setView([data.center.lat, data.center.lng], 11);
    }
  }, [data, visibleDays]);

  const placed = data?.stops?.length || 0;
  const unplaced = data?.unplaced || [];
  const pending = data?.pending || 0;

  return (
    <section aria-labelledby="trip-map-title" className="mt-6 overflow-hidden rounded-xl bg-surface shadow-card ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <h2 id="trip-map-title" className="text-sm font-semibold text-slate-900">
          Trip map
          {placed > 0 && <span className="ml-2 font-normal text-slate-500">{placed} stops</span>}
        </h2>
        {pending > 0 && !data?.unavailable && (
          <span className="text-xs text-slate-500" role="status">Finding {pending} more {pending === 1 ? "place" : "places"}…</span>
        )}
      </div>

      {days.length > 1 && (
        <div role="group" aria-label="Show stops for" className="flex gap-2 overflow-x-auto px-4 pt-3">
          <DayChip active={activeDay === "all"} onClick={() => setActiveDay("all")}>All days</DayChip>
          {days.map((d) => (
            <DayChip key={d.date} active={activeDay === d.date} color={d.color} onClick={() => setActiveDay(d.date)}>
              {d.label}
            </DayChip>
          ))}
        </div>
      )}

      <div className="relative isolate mt-3">
        <div
          ref={containerRef}
          className="h-64 w-full bg-slate-100 sm:h-96"
          role="region"
          aria-label="Map of the trip's stops"
          data-testid="trip-map"
        />
        {data && placed === 0 && (
          <div className="pointer-events-none absolute inset-0 z-[500] flex items-center justify-center p-6">
            <p className="flex items-center gap-2 rounded-lg bg-surface/95 px-4 py-3 text-sm text-slate-600 shadow-card ring-1 ring-slate-200">
              <MapPinOff className="h-4 w-4 text-slate-500" />
              {pending > 0 ? "Placing your stops on the map…" : "Add a location to an event to see it on the map."}
            </p>
          </div>
        )}
      </div>

      {(error || data?.unavailable || unplaced.length > 0) && (
        <div className="space-y-1 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          {error && <p>Couldn't load the map. Try refreshing the page.</p>}
          {data?.unavailable && <p>Map search is busy right now, so some places aren't shown yet. They'll appear on your next visit.</p>}
          {unplaced.length > 0 && (
            <p>
              Not on the map: {unplaced.map((u) => u.location).join(", ")}. Try a more specific place name.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function DayChip({ active, color, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ring-1 transition ${
        active ? "bg-slate-900 text-slate-50 ring-slate-900" : "bg-surface text-slate-700 ring-slate-200 hover:ring-slate-300"
      }`}
    >
      {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" />}
      {children}
    </button>
  );
}
