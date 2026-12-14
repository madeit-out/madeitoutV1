import { describe, it, expect } from "vitest";
import { DAY_COLORS, boundsOf, dayColor, groupStopsByDay } from "./mapData";

const stop = (id, start_time, lat = 1, lng = 2) => ({ _id: id, title: id, location: id, start_time, lat, lng });

describe("groupStopsByDay", () => {
  it("groups by date, labels trip days and numbers stops across the whole trip", () => {
    const days = groupStopsByDay(
      [stop("a", "2026-05-01T09:00:00"), stop("b", "2026-05-01T13:00:00"), stop("c", "2026-05-03T10:00:00")],
      "2026-05-01",
    );
    expect(days.map((d) => d.label)).toEqual(["Day 1", "Day 3"]);
    expect(days[0].stops.map((s) => s.number)).toEqual([1, 2]);
    expect(days[1].stops[0].number).toBe(3);
    expect(days[0].color).not.toBe(days[1].color);
  });

  it("falls back to the date without a trip start, and handles missing times", () => {
    const days = groupStopsByDay([stop("a", "2026-05-02T09:00:00"), stop("b", null)]);
    expect(days.map((d) => d.label)).toEqual(["May 2", "Unscheduled"]);
  });

  it("returns nothing for no stops", () => {
    expect(groupStopsByDay(undefined)).toEqual([]);
  });
});

describe("helpers", () => {
  it("wraps day colors and builds bounds", () => {
    expect(dayColor(DAY_COLORS.length)).toBe(DAY_COLORS[0]);
    expect(boundsOf([stop("a", null, 3, 4)])).toEqual([[3, 4]]);
  });
});
