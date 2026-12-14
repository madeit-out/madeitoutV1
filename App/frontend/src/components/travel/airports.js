// Major airports for the flight search suggestions. Any valid 3-letter IATA
// code still works; this list just makes the common ones easy to pick and
// lets us show city names next to codes.
export const AIRPORTS = [
  ["ATL", "Atlanta", "United States"], ["AMS", "Amsterdam", "Netherlands"],
  ["ATH", "Athens", "Greece"], ["AUS", "Austin", "United States"],
  ["BCN", "Barcelona", "Spain"], ["BER", "Berlin", "Germany"],
  ["BKK", "Bangkok", "Thailand"], ["BOG", "Bogotá", "Colombia"],
  ["BOS", "Boston", "United States"], ["BRU", "Brussels", "Belgium"],
  ["CDG", "Paris", "France"], ["CPH", "Copenhagen", "Denmark"],
  ["CPT", "Cape Town", "South Africa"], ["CUN", "Cancún", "Mexico"],
  ["DEN", "Denver", "United States"], ["DFW", "Dallas", "United States"],
  ["DOH", "Doha", "Qatar"], ["DUB", "Dublin", "Ireland"],
  ["DXB", "Dubai", "United Arab Emirates"], ["EWR", "Newark", "United States"],
  ["EZE", "Buenos Aires", "Argentina"], ["FCO", "Rome", "Italy"],
  ["FRA", "Frankfurt", "Germany"], ["GRU", "São Paulo", "Brazil"],
  ["HKG", "Hong Kong", "Hong Kong"], ["HND", "Tokyo", "Japan"],
  ["HNL", "Honolulu", "United States"], ["IAD", "Washington", "United States"],
  ["ICN", "Seoul", "South Korea"], ["IST", "Istanbul", "Türkiye"],
  ["JFK", "New York", "United States"], ["KEF", "Reykjavík", "Iceland"],
  ["LAS", "Las Vegas", "United States"], ["LAX", "Los Angeles", "United States"],
  ["LGA", "New York", "United States"], ["LHR", "London", "United Kingdom"],
  ["LGW", "London", "United Kingdom"], ["LIM", "Lima", "Peru"],
  ["LIS", "Lisbon", "Portugal"], ["MAD", "Madrid", "Spain"],
  ["MCO", "Orlando", "United States"], ["MEX", "Mexico City", "Mexico"],
  ["MIA", "Miami", "United States"], ["MSP", "Minneapolis", "United States"],
  ["MUC", "Munich", "Germany"], ["MXP", "Milan", "Italy"],
  ["NRT", "Tokyo", "Japan"], ["ORD", "Chicago", "United States"],
  ["OPO", "Porto", "Portugal"], ["PDX", "Portland", "United States"],
  ["PHL", "Philadelphia", "United States"], ["PHX", "Phoenix", "United States"],
  ["PRG", "Prague", "Czechia"], ["SAN", "San Diego", "United States"],
  ["SEA", "Seattle", "United States"], ["SFO", "San Francisco", "United States"],
  ["SIN", "Singapore", "Singapore"], ["SYD", "Sydney", "Australia"],
  ["VIE", "Vienna", "Austria"], ["YUL", "Montréal", "Canada"],
  ["YVR", "Vancouver", "Canada"], ["YYC", "Calgary", "Canada"],
  ["YYZ", "Toronto", "Canada"], ["ZRH", "Zurich", "Switzerland"],
].map(([code, city, country]) => ({ code, city, country }));

const byCode = Object.fromEntries(AIRPORTS.map((a) => [a.code, a]));

export const airportCity = (code = "") => byCode[code.toUpperCase()]?.city || "";

/** Best airport code for a trip destination like "Lisbon, Portugal". */
export function airportForDestination(destination = "") {
  const city = destination.split(",")[0].trim().toLowerCase();
  if (!city) return "";
  const match = AIRPORTS.find((a) => a.city.toLowerCase() === city);
  return match ? match.code : "";
}

/** Accepts "LIS", "lis" or "Lisbon (LIS)" and returns "LIS". */
export function toAirportCode(value = "") {
  const v = value.trim();
  const inParens = v.match(/\(([A-Za-z]{3})\)\s*$/);
  if (inParens) return inParens[1].toUpperCase();
  if (/^[A-Za-z]{3}$/.test(v)) return v.toUpperCase();
  return airportForDestination(v);
}
