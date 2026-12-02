/* Sign in, create a login from an invite link, and route people to the right place. */
(function () {
  const e = PL.esc;
  const box = document.getElementById('box');
  const q = new URLSearchParams(location.search);
  const inviteRaw = q.get('invite') || '';
  const dot = inviteRaw.indexOf('.');
  const invite = dot > 0 ? { slug: inviteRaw.slice(0, dot).replace(/[^a-z0-9-]/g, ''), code: inviteRaw.slice(dot + 1).replace(/[^a-z0-9]/g, '') } : null;
  const next = (q.get('next') || '').replace(/[^\w./?=&-]/g, '');

  if (!DB.ready) { box.innerHTML = '<h1>Not connected yet</h1><p>The site\'s backend isn\'t set up. Check assets/config.js.</p>'; return; }

  function form({ title, intro, submit, email = '', createMode, alt }) {
    box.innerHTML = `
      <h1>${e(title)}</h1>
      ${intro ? `<p>${intro}</p>` : ''}
      <form id="f" style="display:flex;flex-direction:column;gap:12px">
        <label class="field">Email<input id="em" type="email" autocomplete="email" required value="${e(email)}"></label>
        <label class="field">${createMode ? 'Choose a password (8+ characters)' : 'Password'}<input id="pw" type="password" autocomplete="${createMode ? 'new-password' : 'current-password'}" required minlength="${createMode ? 8 : 1}"></label>
        <p class="msg" id="msg" role="status"></p>
        <button class="btn btn-dark" type="submit" id="go">${e(submit)}</button>
      </form>
      ${alt || ''}`;
  }

  async function afterAuth() {
    if (invite) {
      box.innerHTML = '<p>Linking your page…</p>';
      try { await DB.claim(invite.slug, invite.code); location.replace('editor.html?a=' + encodeURIComponent(invite.slug)); }
      catch (err) {
        const mine = await DB.myAgents().catch(() => []);
        if (mine.some((a) => a.slug === invite.slug)) { location.replace('editor.html?a=' + encodeURIComponent(invite.slug)); return; }
        box.innerHTML = `<h1>Invite problem</h1><p>${e(err.message)}</p><button class="btn" id="out">Sign out</button>`;
        document.getElementById('out').onclick = async () => { await DB.signOut(); location.reload(); };
      }
      return;
    }
    if (next) { location.replace(next); return; }
    if (await DB.isAdmin()) { location.replace('admin/'); return; }
    const mine = await DB.myAgents().catch(() => []);
    if (mine.length === 1) { location.replace('editor.html?a=' + encodeURIComponent(mine[0].slug)); return; }
    const u = await DB.user();
    if (mine.length > 1) {
      box.innerHTML = `<h1>Your pages</h1>${mine.map((a) => `<a class="btn" href="editor.html?a=${e(a.slug)}">${e(a.name)}</a>`).join('')}<button class="switch-link" id="out">Sign out</button>`;
    } else {
      box.innerHTML = `<h1>You're signed in</h1>
        <p>Your login (${e(u && u.email)}) isn't linked to an agent page yet. Open the invite link from your email to connect it.</p>
        <p><b>Setting up the site?</b> Make this login the admin by running this in Supabase → SQL Editor, then reload:</p>
        <pre>insert into public.admins (user_id)
select id from auth.users where email = '${e(u && u.email)}';</pre>
        <button class="btn" id="out">Sign out</button>`;
    }
    document.getElementById('out').onclick = async () => { await DB.signOut(); location.reload(); };
  }

  function showSignIn(msg) {
    form({
      title: invite ? 'Sign in to link your page' : 'Sign in',
      intro: invite ? 'You already have a login. Sign in and we\'ll connect it to your page.' : 'For Porchlight agents and admins.',
      submit: 'Sign in', email: q.get('email') || '',
      alt: `<p>${invite ? 'New here? <button class="switch-link" id="toCreate">Create your login</button>' : 'Have an invite? Use the link in your invite email. <button class="switch-link" id="toCreate">Create a login</button>'}</p>
            <p><button class="switch-link" id="forgot">Forgot your password?</button></p>`
    });
    if (msg) setMsg(msg, true);
    document.getElementById('toCreate').onclick = showCreate;
    document.getElementById('forgot').onclick = () => setMsg('Ask the person who invited you for a new invite link. If it won\'t let you reuse your email, they can remove your old login in Supabase first.', false);
    document.getElementById('f').onsubmit = async (ev) => {
      ev.preventDefault(); busy(true);
      try { await DB.signIn(val('em'), val('pw')); await afterAuth(); }
      catch (err) { setMsg(err.message, true); busy(false); }
    };
  }

  function showCreate() {
    form({
      title: invite ? 'Set up your Porchlight login' : 'Create a login',
      intro: invite ? `You've been invited to manage the page <b>/${e(invite.slug)}/</b>. Pick the email and password you'll use to sign in.` : 'A login on its own can\'t edit anything. An invite link or admin access connects it to pages.',
      submit: invite ? 'Create login and open my page' : 'Create login', email: q.get('email') || '', createMode: true,
      alt: '<p>Already have a login? <button class="switch-link" id="toSignIn">Sign in</button></p>'
    });
    document.getElementById('toSignIn').onclick = () => showSignIn();
    document.getElementById('f').onsubmit = async (ev) => {
      ev.preventDefault();
      if (val('pw').length < 8) { setMsg('Use a password with at least 8 characters.', true); return; }
      busy(true);
      try {
        const r = await DB.signUp(val('em'), val('pw'));
        if (!r.session) { setMsg('Check your email to confirm your login, then come back to this link. (Site admin: turn off "Confirm email" in Supabase → Authentication to skip this step.)', false); busy(false); return; }
        await afterAuth();
      } catch (err) {
        if (/Sign in instead/.test(err.message)) { showSignIn(err.message); return; }
        setMsg(err.message, true); busy(false);
      }
    };
  }

  function val(id) { return document.getElementById(id).value.trim(); }
  function setMsg(t, err) { const m = document.getElementById('msg'); if (m) { m.textContent = t; m.className = 'msg' + (err ? ' err' : ''); } }
  function busy(on) {
    const b = document.getElementById('go'); if (!b) return;
    b.disabled = on;
    if (on) { b.dataset.t = b.textContent; b.textContent = 'One moment…'; } else if (b.dataset.t) b.textContent = b.dataset.t;
  }

  (async () => {
    if (q.get('signout')) { await DB.signOut(); history.replaceState(null, '', 'login.html'); }
    if (await DB.user()) { await afterAuth(); return; }
    if (invite) showCreate(); else showSignIn();
  })();
})();
