// City vs City: every city or town of about 15,000 people or more, worldwide (cities-data.js, from GeoNames). Shared by
// the city picker and the score server (validation). A fixed list keeps the leaderboard clean: no typos, no rude names.
// A city's label ("Pune, India"; "Raipur, Chhattisgarh, India" when a country has two) is its id: results are stored under it.
// Big file: only the server imports it straight away; pages load it once someone picks a city.
import { COUNTRIES, ROWS } from './cities-data.js';

/** Lower case, no accents, punctuation as spaces, so "sao paulo" finds São Paulo. */
export const fold = (s) =>
  String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/ı/g, 'i').replace(/đ/g, 'd').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/œ/g, 'oe')
    .replace(/['’‘`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Biggest first. */
export const CITIES = ROWS.split('\n').map((l) => {
  const [name, region, cc] = l.split('|');
  const country = COUNTRIES[cc];
  return { name, cc, label: [name, region, country === name ? '' : country].filter(Boolean).join(', ') };
});
const byLabel = new Map(CITIES.map((c) => [c.label, c]));

// The first version had 110 cities stored by bare name ("Mumbai"). They mean the biggest city of that name; these few
// were spelled differently or have a bigger namesake.
const OLD_NAMES = { Goa: 'Panaji, India', Zurich: 'Zürich, Switzerland' };
const OLD = 'Mumbai|Delhi|Bengaluru|Hyderabad|Chennai|Kolkata|Pune|Ahmedabad|Jaipur|Surat|Lucknow|Kanpur|Nagpur|Indore|Bhopal|Patna|Vadodara|Ludhiana|Agra|Nashik|Rajkot|Varanasi|Amritsar|Chandigarh|Coimbatore|Kochi|Thiruvananthapuram|Visakhapatnam|Vijayawada|Madurai|Mysuru|Mangaluru|Guwahati|Bhubaneswar|Ranchi|Raipur|Dehradun|Noida|Gurugram|Thane|Navi Mumbai|Udaipur|Jodhpur|New York|Los Angeles|Chicago|Houston|San Francisco|Seattle|Toronto|Vancouver|Mexico City|São Paulo|Rio de Janeiro|Buenos Aires|Bogotá|Lima|London|Manchester|Dublin|Paris|Berlin|Munich|Madrid|Barcelona|Lisbon|Rome|Milan|Amsterdam|Brussels|Vienna|Stockholm|Oslo|Copenhagen|Helsinki|Warsaw|Prague|Istanbul|Athens|Cairo|Lagos|Nairobi|Johannesburg|Cape Town|Dubai|Abu Dhabi|Riyadh|Doha|Karachi|Lahore|Dhaka|Kathmandu|Colombo|Singapore|Kuala Lumpur|Jakarta|Bangkok|Manila|Ho Chi Minh City|Hong Kong|Shanghai|Beijing|Seoul|Tokyo|Osaka|Sydney|Melbourne|Auckland'.split('|');
for (const n of OLD) OLD_NAMES[n] ??= CITIES.find((c) => c.name === n)?.label;

/** The label a city is stored under, or '' if it isn't on the list. Accepts the old bare names. */
export const cityLabel = (s) => (typeof s !== 'string' ? '' : byLabel.has(s) ? s : Object.hasOwn(OLD_NAMES, s) ? OLD_NAMES[s] || '' : '');

/** The country code of a label on the list. */
export const countryOf = (label) => byLabel.get(label)?.cc || '';

// Other names people still type.
const ALIASES = {
  bangalore: 'Bengaluru', bombay: 'Mumbai', calcutta: 'Kolkata', madras: 'Chennai', mysore: 'Mysuru', mangalore: 'Mangaluru', gurgaon: 'Gurugram',
  cochin: 'Kochi', trivandrum: 'Thiruvananthapuram', vizag: 'Visakhapatnam', baroda: 'Vadodara', goa: 'Panaji', panjim: 'Panaji', 'new york city': 'New York',
  nyc: 'New York', saigon: 'Ho Chi Minh City', peking: 'Beijing', kiev: 'Kyiv', rangoon: 'Yangon',
};

let folded;
/** Best matches for what was typed: names that start with it first, then words inside, each biggest first. `cc`: one country only. */
export function searchCities(text, max = 8, cc = '') {
  const q = fold(text);
  if (!q) return [];
  folded ??= CITIES.map((c) => fold(c.label));
  const alias = q.length >= 3 ? Object.keys(ALIASES).filter((a) => a.startsWith(q)).map((a) => fold(ALIASES[a])) : [];
  const first = [];
  const inside = [];
  for (let i = 0; i < CITIES.length && first.length < max; i++) {
    if (cc && CITIES[i].cc !== cc) continue;
    const f = folded[i];
    if (f.startsWith(q) || alias.some((a) => f.startsWith(`${a} `))) first.push(CITIES[i]);
    else if (inside.length < max && f.includes(` ${q}`)) inside.push(CITIES[i]);
  }
  return [...first, ...inside].slice(0, max);
}
