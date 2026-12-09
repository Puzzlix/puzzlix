// Optional sign-in: claim your rating, keep it on every device, appear on the public leaderboard.
// Google sign-in when site.config.json has a googleClientId; in playtests a local "test sign-in" stands in for it.
import * as site from './site.js';

const mode = site.siteMode();
let me = null; // { username } once known

/** Who is signed in here, or null. Also links this browser's player id to the account (cheap if already linked). */
export async function whoAmI() {
  if (!site.online() || !site.getSession(mode)) return null;
  try {
    const d = await site.api('/auth/me');
    if (!d.account) {
      site.setSession('', mode);
      return null;
    }
    me = d.account;
    site.api('/auth/link', { player: site.playerId(mode) }).catch(() => {});
    if (d.ratings?.all) site.saveRating(d.ratings.all, mode);
    return me;
  } catch {
    return null;
  }
}

function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve();
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = ok;
    s.onerror = fail;
    document.head.appendChild(s);
  });
}

async function finish(res, el, onChange) {
  site.setSession(res.session, mode);
  if (res.ratings?.all) site.saveRating(res.ratings.all, mode);
  me = { username: res.username };
  if (!me.username) return pickName(el, onChange);
  onChange?.(me);
}

/** Asks for a username (the public name on boards and the profile link). */
function pickName(el, onChange) {
  el.innerHTML = `<h2>Pick your username</h2>
    <p class="lg-small">It shows on the leaderboard and in your profile link. 3 to 20 letters, numbers or _.</p>
    <label class="lg-field">Username<input id="ac-name" maxlength="20" autocomplete="username" value="${site.esc((site.getNick() || '').replace(/[^A-Za-z0-9_]/g, ''))}"></label>
    <div class="lg-actions"><button class="pf-btn" id="ac-save">Save</button></div><p class="lg-small" id="ac-err"></p>`;
  el.querySelector('#ac-save').onclick = async () => {
    try {
      const d = await site.api('/auth/username', { username: el.querySelector('#ac-name').value.trim() });
      me = { username: d.username };
      site.setNick(d.username);
      onChange?.(me);
    } catch (e) {
      el.querySelector('#ac-err').textContent = e.message;
    }
  };
}

/**
 * Draws the sign-in card into `el`: the pitch and the buttons when signed out, your name and a sign-out link when
 * signed in, the username step when it's missing. onChange(account|null) runs after any change.
 */
export async function mountSignIn(el, onChange) {
  if (!site.online()) return (el.hidden = true);
  const acc = me || (await whoAmI());
  if (acc && !acc.username) return pickName(el, onChange);
  if (acc) {
    el.innerHTML = `<p class="lg-small">Signed in as <b>${site.esc(acc.username)}</b> · <a class="pf-link" href="../profile/?u=${encodeURIComponent(acc.username)}">Share your profile</a> · <button id="ac-out">Sign out</button></p>`;
    el.querySelector('#ac-out').onclick = async () => {
      await site.api('/auth/signout', {}).catch(() => {});
      site.setSession('', mode);
      me = null;
      mountSignIn(el, onChange);
      onChange?.(null);
    };
    return;
  }
  const gid = site.CFG.googleClientId;
  el.innerHTML = `<h2>Claim your rating</h2>
    <p class="lg-small">Sign in to keep your rating on every device and get ranked on the leaderboard. Playing never needs an account.</p>
    <div class="ac-buttons">${gid ? '<div id="ac-google"></div>' : ''}${site.CFG.dev ? '<button class="pf-btn ghost" id="ac-dev">🧪 Test sign-in</button>' : ''}</div>
    ${!gid && !site.CFG.dev ? '<p class="lg-small">Sign-in is coming soon.</p>' : ''}<p class="lg-small" id="ac-err"></p>`;
  const err = (e) => (el.querySelector('#ac-err').textContent = e.message || String(e));
  el.querySelector('#ac-dev')?.addEventListener('click', async () => {
    const name = prompt('Test account name (playtest only)', 'tester');
    if (!name) return;
    try {
      await finish(await site.api('/auth/dev', { player: site.playerId(mode), name }), el, onChange);
    } catch (e) {
      err(e);
    }
  });
  if (gid) {
    try {
      await loadGoogle();
      google.accounts.id.initialize({
        client_id: gid,
        callback: async ({ credential }) => {
          try {
            await finish(await site.api('/auth/google', { credential, player: site.playerId(mode) }), el, onChange);
          } catch (e) {
            err(e);
          }
        },
      });
      google.accounts.id.renderButton(el.querySelector('#ac-google'), { theme: 'filled_black', shape: 'pill', text: 'continue_with', size: 'large' });
    } catch {
      err("Couldn't load Google sign-in. Check your connection.");
    }
  }
}
