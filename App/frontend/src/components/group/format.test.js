import { describe, expect, it } from "vitest";
import { formatCents, listNames, nameFor } from "./format";

describe("group formatting", () => {
  it("formats cents as dollars without a sign", () => {
    expect(formatCents(24146)).toBe("$241.46");
    expect(formatCents(-500)).toBe("$5.00");
    expect(formatCents(undefined)).toBe("$0.00");
  });

  it("lists names in plain English", () => {
    expect(listNames(["You"])).toBe("You");
    expect(listNames(["You", "Priya"])).toBe("You and Priya");
    expect(listNames(["You", "Priya", "Jordan"])).toBe("You, Priya and Jordan");
    expect(listNames(["A", "B", "C", "D", "E"])).toBe("A, B and 3 others");
  });

  it("calls the signed-in member You", () => {
    expect(nameFor({ id: "1", username: "Guest" }, "1")).toBe("You");
    expect(nameFor({ id: "2", username: "Priya" }, "1")).toBe("Priya");
  });
});
