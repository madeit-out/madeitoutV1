import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { addDays, format } from "date-fns";
import TravelSearch from "./TravelSearch";
import { TravelAPI } from "../../adapters/apiAdapter";
import { airportForDestination, toAirportCode } from "./airports";
import { formatDuration, formatMoney } from "./format";

vi.mock("../../adapters/apiAdapter", () => ({
  TravelAPI: { searchFlights: vi.fn(), searchHotels: vi.fn(), addToTrip: vi.fn() },
}));

const future = (days) => format(addDays(new Date(), days), "yyyy-MM-dd");
const TRIP = { _id: "t1", title: "Lisbon Long Weekend", destination: "Lisbon, Portugal", arrival: `${future(40)}T00:00:00`, departure: `${future(44)}T00:00:00` };
vi.mock("../../context/UserContext", () => ({ useUser: () => ({ trips: [TRIP] }) }));

const OFFER = {
  id: "off_1",
  airline: "Skylark Airways",
  airline_code: "SK",
  logo_url: "",
  price: { amount: 612, currency: "USD" },
  slices: [
    {
      origin: { code: "JFK", city: "" },
      destination: { code: "LIS", city: "" },
      departing_at: "2027-04-02T09:15:00",
      arriving_at: "2027-04-02T19:20:00",
      duration_minutes: 605,
      stops: 0,
      flight_numbers: ["SK101"],
    },
  ],
};

const renderAt = (url) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <TravelSearch />
    </MemoryRouter>
  );

beforeEach(() => vi.clearAllMocks());

describe("travel helpers", () => {
  it("reads airport codes from several formats", () => {
    expect(toAirportCode("lis")).toBe("LIS");
    expect(toAirportCode("Lisbon (LIS)")).toBe("LIS");
    expect(toAirportCode("Lisbon")).toBe("LIS");
    expect(toAirportCode("Atlantis")).toBe("");
    expect(airportForDestination("Mexico City, Mexico")).toBe("MEX");
  });

  it("formats money and durations", () => {
    expect(formatMoney(612.4)).toBe("$612");
    expect(formatMoney(100, "EUR")).toBe("€100");
    expect(formatDuration(605)).toBe("10h 5m");
    expect(formatDuration(45)).toBe("45m");
  });
});

describe("TravelSearch", () => {
  it("prefills from the trip, searches flights and adds one to the trip", async () => {
    TravelAPI.searchFlights.mockResolvedValue({ source: "demo", query: {}, offers: [OFFER] });
    TravelAPI.addToTrip.mockResolvedValue({ events: [{ _id: "e1" }] });
    const user = userEvent.setup();
    renderAt("/travel?trip=t1");

    expect(screen.getByLabelText("To")).toHaveValue("LIS");
    expect(screen.getByLabelText("Depart")).toHaveValue(future(40));
    await user.type(screen.getByLabelText("From"), "jfk");
    await user.click(screen.getByRole("button", { name: /search flights/i }));

    expect(TravelAPI.searchFlights).toHaveBeenCalledWith(
      expect.objectContaining({ origin: "JFK", destination: "LIS", departure_date: future(40), return_date: future(44) })
    );
    expect(await screen.findByRole("heading", { name: "1 flight found" })).toBeInTheDocument();
    expect(screen.getByText(/sample results/i)).toBeInTheDocument();
    expect(screen.getByText("$612")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /add skylark airways flight jfk to lis to trip/i }));
    const sent = TravelAPI.addToTrip.mock.calls[0][2];
    expect(TravelAPI.addToTrip).toHaveBeenCalledWith("t1", "flight", expect.objectContaining({ id: "off_1" }), "demo");
    expect(sent.slices[0].destination.city).toBe("Lisbon");
    expect(await screen.findByText(/added 1 event to lisbon long weekend/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view itinerary/i })).toHaveAttribute("href", "/trips/t1/itinerary");
  });

  it("searches hotels and sends the stay dates when adding", async () => {
    const hotel = { id: "h1", name: "Casa Central", address: "1 Main St", rating: 8.9, room: "Deluxe King", photo_url: "", price: { amount: 450, currency: "USD" }, nights: 3 };
    TravelAPI.searchHotels.mockResolvedValue({ source: "liteapi", query: { checkin: "2027-04-02", checkout: "2027-04-05" }, hotels: [hotel] });
    TravelAPI.addToTrip.mockResolvedValue({ events: [{}, {}] });
    const user = userEvent.setup();
    renderAt("/travel?tab=hotels&trip=t1");

    expect(screen.getByRole("tab", { name: /hotels/i })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Destination")).toHaveValue("Lisbon, Portugal");
    await user.click(screen.getByRole("button", { name: /search hotels/i }));
    expect(await screen.findByRole("heading", { name: "1 hotel found" })).toBeInTheDocument();
    expect(screen.getByText(/litea?pi sandbox/i)).toBeInTheDocument();
    expect(screen.getByText(/\$150\/night/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /add casa central to trip/i }));
    expect(TravelAPI.addToTrip).toHaveBeenCalledWith("t1", "hotel", { ...hotel, checkin: "2027-04-02", checkout: "2027-04-05" }, "liteapi");
  });

  it("asks for a trip before adding, and shows search errors", async () => {
    TravelAPI.searchFlights.mockResolvedValueOnce({ source: "demo", query: {}, offers: [OFFER] });
    const user = userEvent.setup();
    renderAt("/travel");

    await user.type(screen.getByLabelText("From"), "JFK");
    await user.type(screen.getByLabelText("To"), "LIS");
    await user.click(screen.getByRole("button", { name: /search flights/i }));
    await screen.findByRole("heading", { name: "1 flight found" });
    expect(screen.getByText(/choose a trip above/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add skylark/i })).toBeDisabled();

    TravelAPI.searchFlights.mockRejectedValueOnce(new Error("Flight search is busy right now."));
    await user.click(screen.getByRole("button", { name: /search flights/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Flight search is busy right now.");
  });

  it("rejects places it can't turn into airport codes", async () => {
    const user = userEvent.setup();
    renderAt("/travel");
    await user.type(screen.getByLabelText("From"), "Atlantis");
    await user.type(screen.getByLabelText("To"), "LIS");
    await user.click(screen.getByRole("button", { name: /search flights/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/3-letter airport codes/);
    expect(TravelAPI.searchFlights).not.toHaveBeenCalled();
  });
});
