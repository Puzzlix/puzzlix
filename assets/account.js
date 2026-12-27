// Optional sign-in: keep your progress (streaks, stats, badges, rating) on every device, appear on the public leaderboard.
// Everything played before signing in comes along: the device's progress is merged into the account (site.syncProgress).
// Google sign-in when site.config.json has a googleClientId, and email + password with a confirmation link we email
// (emailSignIn). In playtests a local "test sign-in" is offered too, and emails show their link on screen instead.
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
    site.setAccountName(me.username || '');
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

async function finish(res, el, onChange, how) {
  site.track('signed_in', { k: `${how}${res.username ? '' : ', new'}` });
  site.setSession(res.session, mode);
  site.resetSync(mode); // send everything this device has: merging is safe to repeat
  el.innerHTML = '<p class="lg-small">Saving your progress to your account…</p>';
  await site.syncProgress(mode);
  if (res.ratings?.all) site.saveRating(res.ratings.all, mode);
  me = { username: res.username };
  site.setAccountName(res.username || '');
  if (!me.username) return pickName(el, onChange);
  mountSignIn(el, onChange);
  onChange?.(me);
}

/** Asks for a username (the public name on boards and the profile link). */
function pickName(el, onChange) {
  site.track('username_ask');
  el.innerHTML = `<h2>Pick your username</h2>
    <p class="lg-small">It shows ${site.shows('leaderboard') ? 'on the leaderboard and ' : ''}in your profile link. 3 to 20 letters, numbers or _.</p>
    <label class="lg-field">Username<input id="ac-name" maxlength="20" autocomplete="username" value="${site.esc((site.getNick() || '').replace(/[^A-Za-z0-9_]/g, ''))}"></label>
    <div class="lg-actions"><button class="pf-btn" id="ac-save">Save</button></div><p class="lg-small" id="ac-err"></p>`;
  el.querySelector('#ac-save').onclick = async () => {
    try {
      const d = await site.api('/auth/username', { username: el.querySelector('#ac-name').value.trim() });
      me = { username: d.username };
      site.setAccountName(d.username);
      site.track('username_set');
      site.setNick(d.username);
      mountSignIn(el, onChange);
      onChange?.(me);
    } catch (e) {
      el.querySelector('#ac-err').textContent = e.message;
    }
  };
}

/** After sign-up or "forgot password": what to do next, with a resend button. Playtests show the link instead. */
function checkInbox(el, onChange, address, devLink, kind) {
  site.track('email_sent', { k: kind });
  const verify = kind === 'verify';
  el.innerHTML = `<h2>📬 Check your inbox</h2>
    <p>${verify ? 'We sent a link to' : 'If there is an account for'} <b>${site.esc(address)}</b>${verify ? '' : ', we sent it a link'}. ${verify ? 'Open it to confirm your email and finish signing up.' : 'Open it to choose a new password.'}</p>
    <p class="lg-small">It can take a minute. Check your spam folder too.</p>
    ${devLink ? `<p class="lg-small">🧪 Playtest: no email was sent. <a class="pf-link" id="ac-devlink" href="${site.esc(devLink)}">Open the ${verify ? 'confirm' : 'reset'} link</a></p>` : ''}
    <div class="lg-actions">${verify ? '<button class="pf-btn ghost" id="ac-resend">Send it again</button>' : ''}<button class="pf-btn ghost" id="ac-back">Back</button></div>
    <p class="lg-small" id="ac-err" role="alert"></p>`;
  el.querySelector('#ac-back').onclick = () => mountSignIn(el, onChange);
  el.querySelector('#ac-resend')?.addEventListener('click', async () => {
    try {
      const r = await site.api('/auth/email/resend', { email: address });
      el.querySelector('#ac-err').textContent = r.devLink ? 'Sent again (playtest: use the link above).' : 'Sent again.';
    } catch (e) {
      el.querySelector('#ac-err').textContent = e.message;
    }
  });
}

/** Opened a link from one of our emails: confirm the address, or choose a new password. Signs you in either way. */
async function emailLink(el, onChange, q) {
  const clear = () => history.replaceState(null, '', location.pathname);
  const fail = (e) => {
    el.innerHTML = `<h2>That link didn't work</h2><p>${site.esc(e.message)}</p><div class="lg-actions"><button class="pf-btn ghost" id="ac-back">Back to sign in</button></div>`;
    el.querySelector('#ac-back').onclick = () => mountSignIn(el, onChange);
  };
  if (q.get('verify')) {
    el.innerHTML = '<p class="lg-small">Confirming your email…</p>';
    const t = q.get('verify');
    clear();
    try {
      await finish(await site.api('/auth/email/verify', { token: t, player: site.playerId(mode) }), el, onChange, 'email confirmed');
    } catch (e) {
      fail(e);
    }
    return;
  }
  const t = q.get('reset');
  clear();
  el.innerHTML = `<h2>Choose a new password</h2>
    <form id="ac-reset"><label class="lg-field">New password<input id="ac-pass" type="password" autocomplete="new-password" minlength="8" maxlength="200" required></label>
    <div class="lg-actions"><button class="pf-btn" type="submit">Save and sign in</button></div></form><p class="lg-small" id="ac-err" role="alert"></p>`;
  el.querySelector('#ac-reset').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await finish(await site.api('/auth/email/reset', { token: t, password: el.querySelector('#ac-pass').value, player: site.playerId(mode) }), el, onChange, 'password reset');
    } catch (e) {
      if (/link/.test(e.message)) fail(e);
      else el.querySelector('#ac-err').textContent = e.message;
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
    el.innerHTML = `<p class="ac-status in">Signed in as <b>${site.esc(acc.username)}</b></p><p class="lg-small"> Your streaks, stats and badges are saved to your account. · <a class="pf-link" href="../profile/?u=${encodeURIComponent(acc.username)}">Share your profile</a> · <button id="ac-out">Sign out</button></p>`;
    el.querySelector('#ac-out').onclick = async () => {
      await site.api('/auth/signout', {}).catch(() => {});
      site.setSession('', mode);
      site.resetSync(mode);
      site.track('signed_out');
      me = null;
      mountSignIn(el, onChange);
      onChange?.(null);
    };
    return;
  }
  const gid = site.CFG.googleClientId;
  const email = site.CFG.emailSignIn;
  // Links from our emails land here: ?verify=<token> confirms an address, ?reset=<token> sets a new password.
  const q = new URLSearchParams(location.search);
  if (q.get('verify') || q.get('reset')) return emailLink(el, onChange, q);
  site.track('signin_seen');
  el.innerHTML = `<p class="ac-status">You're not signed in. Your progress is saved on this device only.</p>
    <h2>Save your progress</h2>
    <p class="lg-small">Sign in to keep your streaks, stats, badges and rating safe and the same on every device${site.shows('leaderboard') ? ', and get ranked on the leaderboard' : ''}. Everything you've played on this device comes with you. Playing never needs an account.</p>
    <div class="ac-buttons">${gid ? '<div id="ac-google"></div>' : ''}${site.CFG.dev ? '<button class="pf-btn ghost" id="ac-dev">🧪 Test sign-in</button>' : ''}</div>
    ${email ? `${gid || site.CFG.dev ? '<p class="ac-or"><span>or with email</span></p>' : ''}
    <form id="ac-email" novalidate>
      <label class="lg-field">Email<input id="ac-mail" type="email" autocomplete="email" maxlength="200" required></label>
      <label class="lg-field">Password<input id="ac-pass" type="password" autocomplete="current-password" minlength="8" maxlength="200" required></label>
      <div class="lg-actions"><button class="pf-btn" type="submit">Sign in</button><button class="pf-btn ghost" type="button" id="ac-new">Create account</button></div>
      <p class="lg-small"><button type="button" class="ac-textbtn" id="ac-forgot">Forgot your password?</button></p>
    </form>` : ''}
    ${!gid && !email && !site.CFG.dev ? '<p class="lg-small">Sign-in is coming soon.</p>' : ''}<p class="lg-small" id="ac-err" role="alert"></p>`;
  const err = (e) => {
    el.querySelector('#ac-err').textContent = e.message || String(e);
    if (e.message) site.track('signin_error', { k: e.message });
  };
  const form = el.querySelector('#ac-email');
  if (form) {
    const mail = () => el.querySelector('#ac-mail').value.trim();
    const pass = () => el.querySelector('#ac-pass').value;
    const busy = async (fn) => {
      const btns = [...form.querySelectorAll('button')];
      btns.forEach((b) => (b.disabled = true));
      err('');
      try {
        await fn();
      } catch (e) {
        err(e);
      } finally {
        btns.forEach((b) => (b.disabled = false));
      }
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      busy(async () => finish(await site.api('/auth/email/login', { email: mail(), password: pass(), player: site.playerId(mode) }), el, onChange, 'email'));
    };
    el.querySelector('#ac-new').onclick = () =>
      busy(async () => {
        if (pass().length < 8) throw new Error('Pick a password of at least 8 characters, then tap Create account.');
        const r = await site.api('/auth/email/signup', { email: mail(), password: pass() });
        checkInbox(el, onChange, mail(), r.devLink, 'verify');
      });
    el.querySelector('#ac-forgot').onclick = () =>
      busy(async () => {
        if (!mail()) throw new Error('Type your email above first, then tap Forgot your password.');
        const r = await site.api('/auth/email/forgot', { email: mail() });
        checkInbox(el, onChange, mail(), r.devLink, 'reset');
      });
  }
  el.querySelector('#ac-dev')?.addEventListener('click', async () => {
    const name = prompt('Test account name (playtest only)', 'tester');
    if (!name) return;
    try {
      await finish(await site.api('/auth/dev', { player: site.playerId(mode), name }), el, onChange, 'test');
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
            await finish(await site.api('/auth/google', { credential, player: site.playerId(mode) }), el, onChange, 'google');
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
