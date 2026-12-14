import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import AiTripBuilder from "./AiTripBuilder";
import { AiAPI } from "../adapters/apiAdapter";

vi.mock("../adapters/apiAdapter", () => ({
  AiAPI: { draftTrip: vi.fn(), saveDraft: vi.fn() },
}));

const refreshTrips = vi.fn();
vi.mock("../context/UserContext", () => ({ useUser: () => ({ refreshTrips }) }));

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return { ...actual, useNavigate: () => mockNavigate };
});

const DRAFT = {
  title: "Lisbon in Four Days",
  destination: "Lisbon, Portugal",
  summary: "Trams, tiles and pastéis.",
  budget: 900,
  start_date: "2027-03-10",
  end_date: "2027-03-11",
  days: [
    {
      date: "2027-03-10",
      theme: "Alfama",
      events: [
        { title: "Tram 28", location: "Martim Moniz", start_time: "10:00", end_time: "11:30", type: "transport", cost: 3, notes: "" },
        { title: "Fado night", location: "Mouraria", start_time: "20:00", end_time: "22:00", type: "activity", cost: 40, notes: "Book ahead" },
      ],
    },
    { date: "2027-03-11", theme: "Belém", events: [] },
  ],
};

function renderBuilder() {
  return render(
    <MemoryRouter>
      <AiTripBuilder />
    </MemoryRouter>
  );
}

async function draftLisbon(user) {
  AiAPI.draftTrip.mockResolvedValue({ draft: DRAFT });
  renderBuilder();
  await user.click(screen.getByRole("button", { name: "4 days in Lisbon, mid budget" }));
  await user.click(screen.getByRole("button", { name: /draft my trip/i }));
  await screen.findByDisplayValue("Lisbon in Four Days");
}

describe("AiTripBuilder", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends the prompt and start date, then shows an editable draft", async () => {
    const user = userEvent.setup();
    await draftLisbon(user);

    expect(AiAPI.draftTrip).toHaveBeenCalledWith("4 days in Lisbon, mid budget", expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(screen.getByDisplayValue("Tram 28")).toBeInTheDocument();
    expect(screen.getByText("Book ahead")).toBeInTheDocument();
    expect(screen.getByText("$43 planned per person")).toBeInTheDocument();
  });

  it("shows the server's error when drafting fails", async () => {
    const user = userEvent.setup();
    AiAPI.draftTrip.mockRejectedValue(new Error("You've used all 5 AI drafts for today."));
    renderBuilder();
    await user.type(screen.getByLabelText(/where do you want to go/i), "Rome for a weekend");
    await user.click(screen.getByRole("button", { name: /draft my trip/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("used all 5 AI drafts");
  });

  it("saves the edited draft and opens the new trip", async () => {
    const user = userEvent.setup();
    await draftLisbon(user);

    const title = screen.getByDisplayValue("Lisbon in Four Days");
    await user.clear(title);
    await user.type(title, "Our Lisbon");
    await user.click(screen.getByRole("button", { name: "Remove Tram 28" }));
    const day2 = screen.getByRole("region", { name: "Day 2" });
    await user.click(within(day2).getByRole("button", { name: /add a stop/i }));
    await user.type(within(day2).getByLabelText("Event title"), "Pastéis de Belém");
    await user.click(screen.getByRole("button", { name: /add a day/i }));

    AiAPI.saveDraft.mockResolvedValue({ trip: { _id: "trip123" } });
    await user.click(screen.getByRole("button", { name: /save trip/i }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/trips/trip123/itinerary"));
    const saved = AiAPI.saveDraft.mock.calls[0][0];
    expect(saved.title).toBe("Our Lisbon");
    expect(saved.days).toHaveLength(3);
    expect(saved.end_date).toBe("2027-03-12");
    expect(saved.days[0].events.map((e) => e.title)).toEqual(["Fado night"]);
    expect(saved.days[1].events[0]).toMatchObject({ title: "Pastéis de Belém", start_time: "12:00" });
    expect(saved.days[0]).not.toHaveProperty("key");
    expect(refreshTrips).toHaveBeenCalled();
  });
});
