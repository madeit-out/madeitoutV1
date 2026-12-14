import { describe, it, expect } from "vitest";
import { initMonitoring, reportError, scrubEvent, maskEmails } from "./monitoring";

describe("monitoring", () => {
  it("does nothing when no DSN is configured", () => {
    expect(import.meta.env.VITE_SENTRY_DSN).toBeFalsy();
    expect(initMonitoring()).toBeNull();
    expect(() => reportError(new Error("boom"))).not.toThrow();
  });

  it("masks email addresses and drops the user before sending", () => {
    const event = scrubEvent({
      user: { email: "ana@example.com", ip_address: "1.2.3.4" },
      message: "invite failed for ana@example.com",
      exception: { values: [{ type: "Error", value: "no user ana@example.com" }] },
      breadcrumbs: [{ message: "sent to ana@example.com" }],
    });
    expect(event.user).toBeUndefined();
    expect(JSON.stringify(event)).not.toContain("example.com");
    expect(maskEmails("a.b+c@mail.co.uk")).toBe("[email]");
  });
});
