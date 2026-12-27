// A country (from a list) and, if you like, a city in it: for the public league boards and for making a league public.
import { esc } from './site.js';
import { COUNTRIES } from './countries.js';
import { countryOfZone } from './zones.js';
import { cityBox, cityBoxHTML } from './city-picker.js';

/** The country this browser's time zone belongs to, or ''. Worked out here: the time zone isn't sent anywhere. */
export function guessCountry() {
  try {
    return countryOfZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return '';
  }
}
const NAMES = Object.entries(COUNTRIES).sort((a, b) => a[1].localeCompare(b[1], 'en'));

export const areaHTML = (id, { cc = '', city = '' } = {}) => `<label class="lg-field" for="${id}-cc">Country
      <select id="${id}-cc"><option value="">Pick a country</option>${NAMES.map(([k, v]) => `<option value="${k}"${k === cc ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
    <div class="ct-pick"><label class="lg-field" for="${id}-city">City <span class="lg-opt">(optional)</span></label>${cityBoxHTML(`${id}-city`, city)}</div>
    <p class="lg-small">City list: <a class="pf-link" href="https://www.geonames.org/" rel="noopener">GeoNames</a> (<a class="pf-link" href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a>), shortened by us.</p>`;

/** `value()`: { cc, city }, or it throws an Error to show, with the box in question focused. */
export function areaFields(id, { onEnter } = {}) {
  const country = document.getElementById(`${id}-cc`);
  const box = cityBox(`${id}-city`, { cc: () => country.value, onEnter });
  const sync = () => (box.input.disabled = !country.value);
  country.onchange = () => (box.clear(), sync());
  sync();
  return async () => {
    const stop = (el, msg) => { el.focus(); throw new Error(msg); };
    if (!country.value) stop(country, 'Pick a country');
    let city;
    try {
      city = await box.value();
    } catch {
      stop(box.input, "Couldn't load the city list. Check your connection");
    }
    if (city === null) stop(box.input, 'Pick a city from the list, or leave it empty');
    return { cc: country.value, city };
  };
}
