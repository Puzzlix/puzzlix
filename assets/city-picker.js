// Picking a city from the fixed list (cities.js): a text box that searches as you type. Used by City vs City and public leagues.
// The city list is a big file: it loads the first time someone types, and the page works without waiting for it.
import { esc } from './site.js';

let lib;
export const cities = () => (lib ??= import('./cities.js').catch((e) => ((lib = null), Promise.reject(e))));

/** The box and its list. `id` is unique on the page; the label is the caller's (`for="${id}"`). */
export const cityBoxHTML = (id, value = '') =>
  `<div class="lg-field ct-box"><input id="${id}" role="combobox" aria-expanded="false" aria-controls="${id}-list" aria-autocomplete="list" placeholder="Start typing to search" value="${esc(value)}" autocomplete="off" autocapitalize="words" spellcheck="false">
        <ul id="${id}-list" role="listbox" aria-label="Cities" hidden></ul></div>`;

/** Makes the box work. `cc()`: only that country's cities. `onEnter`: Enter with the list closed. `onFail`: the list didn't load. */
export function cityBox(id, { cc = () => '', onEnter, onFail = () => {} } = {}) {
  const input = document.getElementById(id);
  const list = document.getElementById(`${id}-list`);
  let found = [];
  let at = -1;
  const close = () => {
    list.hidden = true;
    at = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const choose = (label) => {
    input.value = label;
    close();
  };
  const mark = () => {
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === at)));
    if (at < 0) return input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-activedescendant', `${id}-o${at}`);
    list.children[at].scrollIntoView({ block: 'nearest' });
  };
  input.oninput = async () => {
    const typed = input.value;
    let m;
    try {
      m = await cities();
    } catch {
      return onFail();
    }
    if (input.value !== typed) return; // typed on while the list loaded
    found = m.searchCities(typed, 8, cc());
    at = -1;
    list.innerHTML = found.length
      ? found.map((c, i) => `<li id="${id}-o${i}" role="option" aria-selected="false" data-i="${i}">${esc(c.label)}</li>`).join('')
      : '<li class="none" role="option" aria-disabled="true">No match. Try the nearest bigger city.</li>';
    list.hidden = !typed.trim();
    input.setAttribute('aria-expanded', String(!list.hidden));
    input.removeAttribute('aria-activedescendant');
  };
  input.onkeydown = (e) => {
    if (e.key === 'Escape') return close();
    if (e.key === 'Enter') {
      if (!list.hidden && found.length) choose(found[Math.max(at, 0)].label);
      else onEnter?.();
      return e.preventDefault();
    }
    if (list.hidden || !found.length || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    at = e.key === 'ArrowDown' ? (at + 1) % found.length : (at <= 0 ? found.length : at) - 1;
    mark();
  };
  input.onblur = close;
  list.onpointerdown = (e) => e.preventDefault(); // keep focus in the box, so the click lands before the list closes
  list.onclick = (e) => {
    const li = e.target.closest('[data-i]');
    if (li) choose(found[li.dataset.i].label);
  };
  return {
    input,
    clear: () => choose(''),
    /** The label on the list for what's in the box: '' when empty, null when it isn't on the list. Throws when the list can't load. */
    async value() {
      const v = input.value.trim();
      if (!v) return '';
      const m = await cities();
      const typed = m.fold(v);
      if (cc()) return m.CITIES.find((c) => c.cc === cc() && (m.fold(c.label) === typed || m.fold(c.name) === typed))?.label || null;
      return m.cityLabel(v) || m.CITIES.find((c) => m.fold(c.label) === typed)?.label || null;
    },
  };
}
