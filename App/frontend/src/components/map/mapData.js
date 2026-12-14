import { differenceInCalendarDays, format, parseISO } from "date-fns";

// One color per trip day, chosen to stay distinct from each other and
// readable on the light basemap. Days past the end of the list wrap around.
export const DAY_COLORS = [
  "#e8692a", // brand orange
  "#2f7d77", // teal
  "#6d5bd0", // violet
  "#0284c7", // sky
  "#be185d", // pink
  "#a16207", // amber
  "#15803d", // green
];

export const dayColor = (index) => DAY_COLORS[index % DAY_COLORS.length];

/**
 * Group map stops (already in visiting order) by calendar day. Every stop gets
 * a trip-wide number, so "3" on the map is the third stop of the whole trip.
 */
export function groupStopsByDay(stops = [], arrival) {
  const byDate = new Map();
  stops.forEach((stop, i) => {
    const date = (stop.start_time || "").split("T")[0] || "unscheduled";
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push({ ...stop, number: i + 1 });
  });
  return [...byDate.entries()].map(([date, dayStops], i) => {
    let label = "Unscheduled";
    if (date !== "unscheduled") {
      const n = arrival ? differenceInCalendarDays(parseISO(date), parseISO(arrival)) + 1 : null;
      label = n && n > 0 ? `Day ${n}` : format(parseISO(date), "MMM d");
    }
    return { date, label, color: dayColor(i), stops: dayStops };
  });
}

/** Latitude/longitude pairs for fitting the map, or [] if there are none. */
export const boundsOf = (stops) => stops.map((s) => [s.lat, s.lng]);
