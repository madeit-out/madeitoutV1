// A consistent, good-looking cover for trips without a photo: a gradient
// picked from the destination name, so the same city always looks the same.
const gradients = [
  "from-orange-400 via-rose-400 to-fuchsia-500",
  "from-teal-400 via-cyan-500 to-sky-600",
  "from-amber-300 via-orange-400 to-red-500",
  "from-emerald-400 via-teal-500 to-cyan-600",
  "from-indigo-400 via-violet-500 to-fuchsia-500",
  "from-sky-400 via-blue-500 to-indigo-600",
];

export function coverGradient(seed = "") {
  let hash = 0;
  for (const ch of seed) hash = (hash * 33 + ch.charCodeAt(0)) >>> 0;
  return `bg-gradient-to-br ${gradients[hash % gradients.length]}`;
}

export function cityName(destination = "") {
  return destination.split(",")[0].trim();
}
