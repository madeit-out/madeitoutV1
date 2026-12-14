import {
  CalendarDays,
  MessageCircle,
  Sparkles,
  Wallet,
  Plane,
  Hotel,
  UtensilsCrossed,
  ArrowRight,
  Github,
} from "lucide-react";
import Family from "../images/Family.png";
import Button from "./ui/Button";
import Logo from "./ui/Logo";
import { AvatarStack } from "./ui/Avatar";
import useStartDemo from "../hooks/useStartDemo";

const REPO_URL = "https://github.com/madeit-out/madeitoutV1";

const features = [
  {
    icon: CalendarDays,
    title: "One shared itinerary",
    body: "Flights, stays and plans for every day, visible to everyone on the trip. No more digging through screenshots.",
  },
  {
    icon: Sparkles,
    title: "AI trip ideas",
    body: "Describe the vibe and get a day-by-day plan to start from, powered by Google Gemini.",
  },
  {
    icon: MessageCircle,
    title: "Group chat per trip",
    body: "Each trip gets its own real-time chat, so decisions stay next to the plan.",
  },
  {
    icon: Wallet,
    title: "Budget at a glance",
    body: "Costs roll up from each event, so the group knows what the trip really costs.",
  },
];

const steps = [
  ["Create a trip", "Pick dates and a destination, or let AI draft the first version."],
  ["Invite your people", "Add friends by username. Everyone sees the same plan."],
  ["Build it together", "Add events, talk it through in chat, and go."],
];

function DemoButton({ size = "lg", className = "" }) {
  const { startDemo, starting, error } = useStartDemo();
  return (
    <div className={className}>
      <Button size={size} onClick={startDemo} disabled={starting} className="w-full sm:w-auto">
        {starting ? "Setting up your demo…" : "Try the live demo"}
        {!starting && <ArrowRight className="h-4 w-4" />}
      </Button>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}

function HeroPreview() {
  const items = [
    { icon: Plane, time: "10:30", title: "Fly JFK to LIS", meta: "$420" },
    { icon: Hotel, time: "15:00", title: "Check in, Alfama", meta: "$540" },
    { icon: UtensilsCrossed, time: "20:00", title: "Dinner in Chiado", meta: "$85" },
  ];
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none">
      <div className="overflow-hidden rounded-2xl shadow-pop ring-1 ring-ink/5 dark:ring-white/10">
        <img src={Family} alt="Family walking on a beach" className="h-72 w-full object-cover sm:h-96" />
      </div>

      <div aria-hidden="true" className="absolute -bottom-10 left-4 right-4 rounded-xl bg-surface p-4 shadow-pop ring-1 ring-ink/5 dark:ring-white/10 sm:left-auto sm:right-6 sm:w-80">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Day 1 · Lisbon</p>
            <p className="font-semibold text-slate-900">Lisbon Long Weekend</p>
          </div>
          <AvatarStack names={["Guest", "Jordan", "Priya"]} />
        </div>
        <ul className="space-y-2">
          {items.map(({ icon: Icon, time, title, meta }) => (
            <li key={title} className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-brand-100 text-brand-700">
                <Icon className="h-4 w-4" />
              </span>
              <span className="flex-1 text-sm">
                <span className="block font-medium text-slate-900">{title}</span>
                <span className="text-xs text-slate-500">{time}</span>
              </span>
              <span className="text-xs font-medium text-slate-600">{meta}</span>
            </li>
          ))}
        </ul>
      </div>

      <div aria-hidden="true" className="absolute -top-4 left-4 hidden items-center gap-2 rounded-full bg-surface px-3 py-2 text-sm shadow-pop ring-1 ring-ink/5 dark:ring-white/10 sm:flex">
        <MessageCircle className="h-4 w-4 text-teal-600" />
        <span className="text-slate-700">
          <b className="font-semibold">Priya:</b> fado night on Saturday?
        </span>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-16 px-4 pb-24 pt-12 sm:px-6 lg:grid-cols-2 lg:pt-20">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-sm font-medium text-brand-700 ring-1 ring-inset ring-brand-200">
            <Sparkles className="h-4 w-4" /> Group trip planner
          </span>
          <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
            Plan the trip together.{" "}
            <span className="text-accent">Actually go.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
            Made It Out puts your group's itinerary, budget and chat in one place, so the trip
            gets planned instead of lost in a group chat.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-start">
            <DemoButton />
            <Button to="/signup" variant="secondary" size="lg" className="w-full sm:w-auto">
              Create an account
            </Button>
          </div>
          <p className="mt-3 text-sm text-slate-500">
            No sign-up needed. The demo comes with sample trips and resets after 24 hours.
          </p>
        </div>
        <HeroPreview />
      </section>

      <section className="border-t border-slate-200 bg-slate-50 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">
              Everything the group needs, nothing it doesn't
            </h2>
            <p className="mt-4 text-lg text-slate-600">
              Built for friends, families and teams who are tired of planning in five different apps.
            </p>
          </div>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, body }) => (
              <div key={title} className="rounded-xl bg-surface p-6 shadow-card ring-1 ring-slate-200">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-accent">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 font-semibold text-slate-900">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight text-slate-900">How it works</h2>
          <ol className="mt-10 grid gap-8 sm:grid-cols-3">
            {steps.map(([title, body], i) => (
              <li key={title}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ink text-sm font-semibold text-white dark:bg-brand-600">
                  {i + 1}
                </span>
                <h3 className="mt-4 font-semibold text-slate-900">{title}</h3>
                <p className="mt-2 text-slate-600">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="px-4 pb-20 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 rounded-2xl bg-ink px-8 py-12 dark:bg-slate-100 dark:ring-1 dark:ring-slate-200 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-bold text-white">See it with real trips in it</h2>
            <p className="mt-2 text-white/75">One click, no account needed.</p>
          </div>
          <DemoButton />
        </div>
      </section>

      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-slate-500 sm:flex-row sm:px-6">
          <Logo />
          <p>React, Flask, Socket.IO, MongoDB and Gemini.</p>
          <a href={REPO_URL} className="inline-flex items-center gap-2 hover:text-slate-900">
            <Github className="h-4 w-4" /> Source on GitHub
          </a>
        </div>
      </footer>
    </>
  );
}
