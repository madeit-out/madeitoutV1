import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../../adapters/apiAdapter", () => ({
  TripAPI: { getTripMap: vi.fn() },
}));

import { TripAPI } from "../../adapters/apiAdapter";
import TripMap from "./TripMap";

const lisbon = {
  center: { lat: 38.72, lng: -9.14 },
  stops: [
    { _id: "1", title: "Check in", type: "lodging", location: "Alfama", start_time: "2026-05-01T15:00:00", lat: 38.71, lng: -9.13 },
    { _id: "2", title: "Dinner", type: "food", location: "Chiado", start_time: "2026-05-01T20:00:00", lat: 38.71, lng: -9.14 },
    { _id: "3", title: "Belém <b>Tower</b>", type: "activity", location: "Belém", start_time: "2026-05-02T16:00:00", lat: 38.69, lng: -9.21 },
  ],
  unplaced: [{ _id: "4", title: "Secret bar", location: "Atlantis" }],
  pending: 0,
  unavailable: false,
};

const pins = (container) => container.querySelectorAll(".trip-map-pin");

describe("TripMap", () => {
  beforeEach(() => TripAPI.getTripMap.mockReset());
  afterEach(() => vi.useRealTimers());

  it("pins every stop with its trip-wide number and lists places it couldn't find", async () => {
    TripAPI.getTripMap.mockResolvedValue(lisbon);
    const { container } = render(<TripMap tripId="t1" arrival="2026-05-01" refreshKey="" />);

    await waitFor(() => expect(pins(container)).toHaveLength(3));
    expect([...pins(container)].map((p) => p.textContent)).toEqual(["1", "2", "3"]);
    expect(screen.getByText("3 stops")).toBeInTheDocument();
    expect(screen.getByText(/Not on the map: Atlantis/)).toBeInTheDocument();
    // Route line for day 1 (two stops); day 2 has a single stop.
    expect(container.querySelectorAll("path.leaflet-interactive")).toHaveLength(1);
  });

  it("filters to one day", async () => {
    TripAPI.getTripMap.mockResolvedValue(lisbon);
    const { container } = render(<TripMap tripId="t1" arrival="2026-05-01" refreshKey="" />);
    await waitFor(() => expect(pins(container)).toHaveLength(3));

    await userEvent.click(screen.getByRole("button", { name: /Day 2/ }));
    expect(pins(container)).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Day 2/ })).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(screen.getByRole("button", { name: "All days" }));
    expect(pins(container)).toHaveLength(3);
  });

  it("shows user text in popups as text, not HTML", async () => {
    TripAPI.getTripMap.mockResolvedValue(lisbon);
    const { container } = render(<TripMap tripId="t1" arrival="2026-05-01" refreshKey="" />);
    await waitFor(() => expect(pins(container)).toHaveLength(3));

    await userEvent.click(pins(container)[2]);
    const title = await waitFor(() => container.querySelector(".trip-map-popup-title"));
    expect(title.textContent).toBe("Belém <b>Tower</b>");
    expect(title.querySelector("b")).toBeNull();
  });

  it("asks again while the server is still finding places", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    TripAPI.getTripMap
      .mockResolvedValueOnce({ ...lisbon, stops: lisbon.stops.slice(0, 1), pending: 2 })
      .mockResolvedValueOnce(lisbon);
    const { container } = render(<TripMap tripId="t1" arrival="2026-05-01" refreshKey="" />);

    await waitFor(() => expect(screen.getByText("Finding 2 more places…")).toBeInTheDocument());
    await act(() => vi.advanceTimersByTimeAsync(1600));
    await waitFor(() => expect(pins(container)).toHaveLength(3));
    expect(TripAPI.getTripMap).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Finding/)).not.toBeInTheDocument();
  });

  it("credits OpenStreetMap and uses no keyed tile provider", async () => {
    TripAPI.getTripMap.mockResolvedValue(lisbon);
    const { container } = render(<TripMap tripId="t1" arrival="2026-05-01" refreshKey="" />);
    await waitFor(() => expect(pins(container)).toHaveLength(3));
    const credit = container.querySelector(".leaflet-control-attribution");
    expect(credit.textContent).toMatch(/OpenStreetMap contributors/);
    expect(credit.textContent).not.toMatch(/CARTO/);
  });

  it("explains an empty map", async () => {
    TripAPI.getTripMap.mockResolvedValue({ center: lisbon.center, stops: [], unplaced: [], pending: 0 });
    render(<TripMap tripId="t1" arrival="2026-05-01" refreshKey="" />);
    expect(await screen.findByText("Add a location to an event to see it on the map.")).toBeInTheDocument();
  });
});
