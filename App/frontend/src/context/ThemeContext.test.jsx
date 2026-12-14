import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider, useTheme } from "./ThemeContext";

function mockSystemDark(dark) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: dark && query.includes("dark"),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

function Probe() {
  const { theme, resolved, setTheme } = useTheme();
  return (
    <div>
      <p>{`${theme}/${resolved}`}</p>
      <button onClick={() => setTheme("dark")}>dark</button>
      <button onClick={() => setTheme("light")}>light</button>
      <button onClick={() => setTheme("system")}>system</button>
    </div>
  );
}

describe("ThemeProvider", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("follows the system setting by default", () => {
    mockSystemDark(true);
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByText("system/dark")).toBeInTheDocument();
    expect(document.documentElement).toHaveClass("dark");
  });

  it("lets the user override and remembers the choice", async () => {
    mockSystemDark(true);
    const user = userEvent.setup();
    render(<ThemeProvider><Probe /></ThemeProvider>);

    await user.click(screen.getByText("light"));
    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem("theme")).toBe("light");

    await user.click(screen.getByText("system"));
    expect(localStorage.getItem("theme")).toBeNull();
    expect(document.documentElement).toHaveClass("dark");
  });
});
