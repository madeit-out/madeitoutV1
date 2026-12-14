const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** 12345 -> "$123.45". Always positive; callers say who owes whom. */
export const formatCents = (cents) => usd.format(Math.abs(cents || 0) / 100);

/** "You" for the signed-in member, otherwise their username. */
export const nameFor = (person, me) => (person?.id === me ? "You" : person?.username || "Someone");

/** "Jordan", "Jordan and Priya", "Jordan, Priya and 2 others". */
export function listNames(names, max = 2) {
  if (names.length <= 1) return names[0] || "";
  if (names.length <= max + 1) return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const rest = names.length - max;
  return `${names.slice(0, max).join(", ")} and ${rest} other${rest === 1 ? "" : "s"}`;
}
