/* Porchlight admin console: create, invite and manage test agents. Data lives in the GitHub repo. */
(function () {
  const e = PL.esc;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const dlg = $('#dlg'), body = $('#dlgBody');
  let INDEX = { agents: [] };
  let CFG = { googleMapsKey: '', adminEmail: '' };

  const pageUrl = (slug) => new URL(slug + '/', document.baseURI).href;
  const editUrl = (slug) => new URL('editor.html?a=' + encodeURIComponent(slug), document.baseURI).href;

  function toast(msg) {
    $$('.toast').forEach((x) => x.remove());
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2800);
  }
  function openDlg(title, html, wire) {
    $('#dlgTitle').textContent = title;
    body.innerHTML = html;
    if (wire) wire();
    if (!dlg.open) dlg.showModal();
  }
  $('#dlgClose').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });

  /* ---------- sign in ---------- */
  function showSignin(msg) {
    $('#signin').hidden = false; $('#dash').hidden = true; $('#who').hidden = true;
    $('#repoIn').value = GH.repo;
    $('#repoHint').textContent = GH.repo.split('/')[1] || GH.repo;
    if (msg) $('#signMsg').textContent = msg;
  }
  $('#signBtn').addEventListener('click', async () => {
    const repo = $('#repoIn').value.trim(), token = $('#tokenIn').value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { $('#signMsg').textContent = 'Repository should look like owner/name.'; return; }
    if (!token) { $('#signMsg').textContent = 'Paste your GitHub token.'; return; }
    $('#signMsg').textContent = 'Checking…';
    GH.setRepo(repo); GH.setToken(token);
    try { await GH.verify(); $('#tokenIn').value = ''; $('#signMsg').textContent = ''; start(); }
    catch (err) { GH.setToken(''); $('#signMsg').textContent = err.status === 401 ? "GitHub didn't accept that token." : err.status === 404 ? "That token can't see " + repo + '. Check its repository access.' : err.message; }
  });
  $('#signOut').addEventListener('click', () => { if (confirm('Sign out and remove the GitHub key from this browser?')) { GH.setToken(''); showSignin(); } });

  /* ---------- dashboard ---------- */
  async function start() {
    $('#signin').hidden = true; $('#dash').hidden = false; $('#who').hidden = false;
    $('#repoName').textContent = GH.repo;
    await load();
  }
  async function load() {
    $('#dashMeta').textContent = 'Loading…';
    try {
      const [idx, cfg] = await Promise.all([GH.readJSON('data/agents.json'), GH.readJSON('data/config.json')]);
      INDEX = idx || { agents: [] };
      CFG = Object.assign({ googleMapsKey: '', adminEmail: '' }, cfg || {});
      render();
    } catch (err) {
      if (err.status === 401) { GH.setToken(''); showSignin('Your GitHub key expired or was revoked. Sign in again.'); return; }
      $('#dashMeta').textContent = "Couldn't load agents: " + err.message;
    }
  }
  $('#refreshBtn').addEventListener('click', load);

  function fmtDate(s) { if (!s) return '—'; const d = new Date(s); return isNaN(d) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }

  function render() {
    const list = INDEX.agents.slice().sort((a, b) => String(b.updated || b.created || '').localeCompare(String(a.updated || a.created || '')));
    const counts = { invited: 0, active: 0, disabled: 0 };
    list.forEach((a) => { counts[a.status] = (counts[a.status] || 0) + 1; });
    $('#dashMeta').textContent = list.length ? `${list.length} ${list.length === 1 ? "agent" : "agents"} · ${counts.active} active · ${counts.invited} invited · ${counts.disabled} turned off` : 'No agents yet';
    $('#setupNote').innerHTML = (!CFG.googleMapsKey || !CFG.adminEmail) ? `<div class="card setup"><b>Finish setup</b><p>${!CFG.adminEmail ? 'Add your email so invites tell agents where to reply. ' : ''}${!CFG.googleMapsKey ? 'Add a Google Maps API key to turn on live Google reviews. ' : ''}<a href="#" id="setupLink">Open settings</a></p></div>` : '';
    const sl = $('#setupLink'); if (sl) sl.addEventListener('click', (ev) => { ev.preventDefault(); openSettings(); });
    $('#rows').innerHTML = list.length ? list.map((a) => `<tr>
      <td><div class="agent-cell"><span class="av" aria-hidden="true">${PL.media(a.photo) ? `<img src="${e(PL.media(a.photo))}" alt="">` : e(PL.initials(a.name))}</span><span><b>${e(a.name)}</b><small>${e(a.email || 'no email')}${a.brokerage ? ' · ' + e(a.brokerage) : ''}</small><small><a href="${e(pageUrl(a.slug))}" target="_blank" rel="noopener">/${e(a.slug)}/</a></small></span></div></td>
      <td><span class="status-pill status-${e(a.status)}" style="margin:0">${e(a.status)}</span>${a.invitedAt ? `<br><small class="muted">invited ${e(fmtDate(a.invitedAt))}</small>` : ''}</td>
      <td>${e(a.homes ?? 0)}</td>
      <td>${e(fmtDate(a.updated || a.created))}</td>
      <td><div class="row-actions">
        <a class="btn btn-sm btn-dark" href="${e(editUrl(a.slug))}">Edit page</a>
        <button class="btn btn-sm" data-invite="${e(a.slug)}">Invite</button>
        <div class="menu"><button class="btn btn-sm" data-menu="${e(a.slug)}" aria-haspopup="true" aria-expanded="false">More</button></div>
      </div></td></tr>`).join('') : `<tr><td colspan="5"><div class="empty-state"><b>No agents yet.</b><p class="muted">Create your first test agent to get their page link.</p><button class="btn btn-dark" id="emptyNew">+ New agent</button></div></td></tr>`;
    const en = $('#emptyNew'); if (en) en.addEventListener('click', openNew);
  }

  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('button');
    if (!ev.target.closest('.menu, .menu-pop')) closeMenus();
    if (!t) return;
    if (t.dataset.invite) openInvite(t.dataset.invite);
    else if (t.dataset.menu) toggleMenu(t);
    else if (t.dataset.act) { closeMenus(); act(t.dataset.act, t.dataset.slug); }
  });
  function closeMenus() {
    $$('.menu-pop').forEach((m) => m.remove());
    $$('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }
  window.addEventListener('resize', closeMenus);
  window.addEventListener('scroll', closeMenus, true);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeMenus(); });
  function toggleMenu(btn) {
    const wasOpen = btn.getAttribute('aria-expanded') === 'true';
    closeMenus();
    if (wasOpen) return;
    const a = INDEX.agents.find((x) => x.slug === btn.dataset.menu);
    if (!a) return;
    const pop = document.createElement('div');
    pop.className = 'menu-pop';
    pop.innerHTML = `
      <a href="${e(pageUrl(a.slug))}" target="_blank" rel="noopener">View live page</a>
      <button data-act="link" data-slug="${e(a.slug)}">Copy link & QR code</button>
      ${a.status !== 'active' ? `<button data-act="active" data-slug="${e(a.slug)}">Mark as active</button>` : ''}
      ${a.status !== 'disabled' ? `<button data-act="disabled" data-slug="${e(a.slug)}">Turn page off</button>` : `<button data-act="active" data-slug="${e(a.slug)}">Turn page back on</button>`}
      <button class="danger" data-act="delete" data-slug="${e(a.slug)}">Delete agent…</button>`;
    /* Attach to the page, not the table, so the table's scroll box can't clip it. */
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    pop.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    const below = window.innerHeight - r.bottom;
    if (below < pop.offsetHeight + 12 && r.top > pop.offsetHeight + 12) pop.style.top = (r.top - pop.offsetHeight - 4) + 'px';
    else pop.style.top = (r.bottom + 4) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    const firstItem = pop.querySelector('a, button'); if (firstItem) firstItem.focus();
  }
  async function act(what, slug) {
    if (what === 'link') return openLink(slug);
    if (what === 'delete') return openDelete(slug);
    if (what === 'active' || what === 'disabled') return setStatus(slug, what);
  }

  /* ---------- create ---------- */
  $('#newBtn').addEventListener('click', openNew);
  function openNew() {
    openDlg('New agent', `
      <p>Creates the agent's page right away. You'll fill it in from the editor, then send them the invite.</p>
      <label class="field">Full name<input id="nName" autocomplete="off" placeholder="e.g. Chris Morgan"></label>
      <label class="field">Email<input id="nEmail" type="email" autocomplete="off" placeholder="agent@brokerage.com"></label>
      <label class="field">Brokerage<input id="nBrok" autocomplete="off" placeholder="e.g. Shoreline Realty Group"></label>
      <label class="field">Page address<input id="nSlug" autocomplete="off" placeholder="chris-morgan"></label>
      <div class="field">Profile photo (optional)
        <div class="headshot"><div class="av-lg" id="nPrev">?</div><label class="btn btn-sm file-btn">Choose photo<input type="file" id="nPhoto" accept="image/*"></label></div>
      </div>
      <p id="nUrl" class="muted"></p>
      <p class="status-msg" id="nMsg" role="status"></p>
      <div class="actions"><button class="btn" type="button" id="nCancel">Cancel</button><button class="btn btn-dark" type="button" id="nSave">Create agent</button></div>`, () => {
      let touched = false;
      let photoBlob = null;
      $('#nPhoto').addEventListener('change', async (ev) => {
        const f = ev.target.files && ev.target.files[0];
        if (!f) return;
        try { photoBlob = await shrink(f, 600, 0.85); $('#nPrev').innerHTML = `<img src="${e(URL.createObjectURL(photoBlob))}" alt="">`; }
        catch (err) { $('#nMsg').textContent = "That photo couldn't be read. Try a JPG or PNG."; }
      });
      $('#nName').addEventListener('input', () => { if (!photoBlob) $('#nPrev').textContent = PL.initials($('#nName').value); });
      const upd = () => { $('#nUrl').textContent = 'Page: ' + pageUrl(PL.slugify($('#nSlug').value) || 'name'); };
      $('#nName').addEventListener('input', () => { if (!touched) $('#nSlug').value = PL.slugify($('#nName').value); upd(); });
      $('#nSlug').addEventListener('input', () => { touched = true; upd(); });
      upd();
      $('#nCancel').addEventListener('click', () => dlg.close());
      $('#nSave').addEventListener('click', async () => {
        const name = $('#nName').value.trim(), email = $('#nEmail').value.trim(), brokerage = $('#nBrok').value.trim();
        const slug = PL.slugify($('#nSlug').value);
        const msg = $('#nMsg');
        if (!name) { msg.textContent = 'Add the agent\'s name.'; return; }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Check the email address.'; return; }
        if (!slug || slug.length < 3) { msg.textContent = 'The page address needs at least 3 letters or numbers.'; return; }
        if (PL.RESERVED.includes(slug)) { msg.textContent = '“' + slug + '” is reserved. Try another.'; return; }
        msg.textContent = 'Creating…'; $('#nSave').disabled = true;
        try {
          const idx = (await GH.readJSON('data/agents.json')) || { agents: [] };
          if (idx.agents.some((a) => a.slug === slug)) { msg.textContent = 'That page address is taken.'; $('#nSave').disabled = false; return; }
          const profile = PL.blank({ slug, name, email, brokerage });
          const now = new Date().toISOString();
          const photoPath = photoBlob ? 'media/' + slug + '/headshot-' + Date.now().toString(36) + '.jpg' : '';
          profile.agent.photo = photoPath;
          idx.agents.push({ slug, name, email, brokerage, photo: photoPath, status: 'invited', created: now, updated: now, homes: 0 });
          await GH.commit([
            ...(photoBlob ? [{ path: photoPath, blob: photoBlob }] : []),
            { path: 'data/agents/' + slug + '/profile.json', text: JSON.stringify(profile, null, 2) + '\n' },
            { path: slug + '/index.html', text: stubHtml(slug, name) },
            { path: 'data/agents.json', text: JSON.stringify(idx, null, 2) + '\n' }
          ], 'Add agent ' + name);
          INDEX = idx; render();
          openDlg('Agent created', `<p><b>${e(name)}</b>'s page is set up and goes live in about a minute.</p>
            <div class="copy-row"><input class="field-like" readonly value="${e(pageUrl(slug))}" aria-label="Page link"><button class="btn btn-sm" id="cp1" type="button">Copy</button></div>
            <p class="status-msg" id="liveMsg" role="status">Going live… GitHub Pages usually takes about a minute.</p>
            <p>Next: add their details, headshot, video, homes and reviews in the editor, then send the invite.</p>
            <div class="actions"><button class="btn" type="button" id="goInv">Send invite</button><a class="btn btn-dark" href="${e(editUrl(slug))}">Open editor</a></div>`, () => {
            $('#cp1').addEventListener('click', () => copy(pageUrl(slug)));
            $('#goInv').addEventListener('click', () => openInvite(slug));
            waitLive(slug, $('#liveMsg'));
          });
        } catch (err) { msg.textContent = "Couldn't create the agent: " + err.message; $('#nSave').disabled = false; }
      });
    });
    setTimeout(() => $('#nName').focus(), 30);
  }

  function shrink(file, max, quality) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('bad image'))), 'image/jpeg', quality);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
      img.src = url;
    });
  }

  /* Poll the public page until GitHub Pages has published it. */
  async function waitLive(slug, el) {
    const url = pageUrl(slug);
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, i === 0 ? 15000 : 10000));
      if (!el.isConnected) return;
      try {
        const res = await fetch(url + '?check=' + Date.now(), { cache: 'no-store' });
        if (res.ok) { el.innerHTML = `Live now: <a href="${e(url)}" target="_blank" rel="noopener">open the page</a>`; el.style.color = 'var(--green)'; return; }
      } catch (err) { /* keep waiting */ }
    }
    if (el.isConnected) el.textContent = 'Still publishing. Check the repo\'s Actions tab if it doesn\'t appear in a few minutes.';
  }

  function stubHtml(slug, name) {
    const s = PL.esc(slug), n = PL.esc(name);
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base href="../">
<title>${n} · Porchlight</title>
<meta name="robots" content="noindex">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="assets/vendor/leaflet/leaflet.css">
<link rel="stylesheet" href="assets/style.css">
<link rel="stylesheet" href="assets/profile.css">
</head>
<body>
<main class="profile" id="app" aria-live="polite"></main>
<script>window.PL_SLUG = "${s}";</script>
<script src="assets/vendor/leaflet/leaflet.js"></script>
<script src="assets/data.js"></script>
<script src="assets/profile.js"></script>
</body>
</html>
`;
  }

  /* ---------- invite ---------- */
  function openInvite(slug) {
    const a = INDEX.agents.find((x) => x.slug === slug);
    if (!a) return;
    const first = String(a.name).split(' ')[0];
    const reply = CFG.adminEmail ? CFG.adminEmail : 'me';
    const subject = 'Your Porchlight test page';
    const text = `Hi ${first},

Thanks for helping test Porchlight, a digital business card built for Connecticut agents. I've set up your page here:

${pageUrl(slug)}

To finish it, reply${CFG.adminEmail ? ' to ' + CFG.adminEmail : ''} with whatever you'd like on it:
- A headshot
- A short video hello (under a minute, filmed on your phone is perfect)
- Your recent sold, active and coming-soon homes (addresses are enough; photos only if they're yours to use)
- Your Google Business Profile name, and your Zillow, Homes.com and Realtor.com profile links
- Your CT license number, brokerage address and phone

I'll add everything and send you the final link to put on your card.

Thanks!`;
    openDlg('Invite ' + a.name, `
      <p>This opens your email app with the invite ready to send. GitHub can't send email itself, so it goes from your own account.</p>
      <label class="field">To<input id="iTo" type="email" value="${e(a.email || '')}"></label>
      <label class="field">Message<textarea id="iBody" style="min-height:280px">${e(text)}</textarea></label>
      <div class="actions"><button class="btn" type="button" id="iCopy">Copy message</button><button class="btn btn-dark" type="button" id="iSend">Open in email app</button></div>`, () => {
      $('#iCopy').addEventListener('click', () => copy($('#iBody').value));
      $('#iSend').addEventListener('click', async () => {
        const to = $('#iTo').value.trim();
        location.href = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent($('#iBody').value);
        try {
          const idx = (await GH.readJSON('data/agents.json')) || { agents: [] };
          const row = idx.agents.find((x) => x.slug === slug);
          if (row) { row.invitedAt = new Date().toISOString(); if (to) row.email = to; await GH.commit([{ path: 'data/agents.json', text: JSON.stringify(idx, null, 2) + '\n' }], 'Invite ' + row.name); INDEX = idx; render(); }
        } catch (err) { /* the email still opened; tracking can fail quietly */ }
        dlg.close();
      });
    });
  }

  /* ---------- link + QR ---------- */
  function openLink(slug) {
    const url = pageUrl(slug);
    let svg = '';
    try { const qr = qrcode(0, 'M'); qr.addData(url); qr.make(); svg = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch (err) { svg = '<p class="muted">QR code library didn\'t load.</p>'; }
    openDlg('Page link', `
      <div class="copy-row"><input readonly value="${e(url)}" aria-label="Page link" style="height:44px;padding:0 12px;border-radius:10px;border:1px solid #C9C3B7"><button class="btn btn-sm" id="lCopy" type="button">Copy</button></div>
      <div class="qr-box" id="qrBox">${svg}</div>
      <p>Write this link to an NFC card or sticker with a free app like NFC Tools, or print the QR code.</p>
      <div class="actions"><button class="btn" id="qrDl" type="button">Download QR (SVG)</button></div>`, () => {
      $('#lCopy').addEventListener('click', () => copy(url));
      $('#qrDl').addEventListener('click', () => {
        const s = $('#qrBox svg'); if (!s) return;
        const blob = new Blob([s.outerHTML], { type: 'image/svg+xml' });
        const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = slug + '-qr.svg';
        document.body.appendChild(link); link.click(); link.remove();
      });
    });
  }
  function copy(text) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Copied'), () => toast('Copy failed. Select the text and copy it.'));
  }

  /* ---------- status ---------- */
  async function setStatus(slug, status) {
    try {
      toast('Saving…');
      const [idx, prof] = await Promise.all([GH.readJSON('data/agents.json'), GH.readJSON('data/agents/' + slug + '/profile.json')]);
      const row = idx.agents.find((x) => x.slug === slug);
      if (!row || !prof) throw new Error('agent not found');
      row.status = status; prof.status = status; row.updated = prof.updated = new Date().toISOString();
      await GH.commit([
        { path: 'data/agents.json', text: JSON.stringify(idx, null, 2) + '\n' },
        { path: 'data/agents/' + slug + '/profile.json', text: JSON.stringify(prof, null, 2) + '\n' }
      ], (status === 'disabled' ? 'Turn off ' : 'Activate ') + row.name);
      INDEX = idx; render();
      toast(status === 'disabled' ? 'Page turned off' : 'Marked active');
    } catch (err) { toast("Couldn't update: " + err.message); }
  }

  /* ---------- delete ---------- */
  function openDelete(slug) {
    const a = INDEX.agents.find((x) => x.slug === slug);
    if (!a) return;
    openDlg('Delete ' + a.name, `
      <p>This removes ${e(a.name)}'s page, data, photos and video from the site. Their link will stop working. The files stay in the repo's history.</p>
      <label class="field">Type <b>${e(slug)}</b> to confirm<input id="dConf" autocomplete="off"></label>
      <p class="status-msg" id="dMsg" role="status"></p>
      <div class="actions"><button class="btn" type="button" id="dCancel">Cancel</button><button class="btn btn-dark" type="button" id="dGo" style="background:#B42318;border-color:#B42318">Delete agent</button></div>`, () => {
      $('#dCancel').addEventListener('click', () => dlg.close());
      $('#dGo').addEventListener('click', async () => {
        if ($('#dConf').value.trim() !== slug) { $('#dMsg').textContent = 'Type the page address exactly to confirm.'; return; }
        $('#dMsg').textContent = 'Deleting…'; $('#dGo').disabled = true;
        try {
          const paths = (await GH.listTree('data/agents/' + slug + '/')).concat(await GH.listTree('media/' + slug + '/'), await GH.listTree(slug + '/index.html'));
          const idx = (await GH.readJSON('data/agents.json')) || { agents: [] };
          idx.agents = idx.agents.filter((x) => x.slug !== slug);
          await GH.commit(paths.map((p) => ({ path: p, delete: true })).concat([{ path: 'data/agents.json', text: JSON.stringify(idx, null, 2) + '\n' }]), 'Delete agent ' + a.name);
          INDEX = idx; render(); dlg.close(); toast(a.name + ' deleted');
        } catch (err) { $('#dMsg').textContent = "Couldn't delete: " + err.message; $('#dGo').disabled = false; }
      });
    });
  }

  /* ---------- settings ---------- */
  $('#settingsBtn').addEventListener('click', openSettings);
  function openSettings() {
    openDlg('Settings', `
      <label class="field">Your email (invites ask agents to reply here)<input id="sEmail" type="email" value="${e(CFG.adminEmail)}"></label>
      <label class="field">Google Maps API key (for live Google reviews)<input id="sKey" autocomplete="off" value="${e(CFG.googleMapsKey)}" placeholder="AIza..."></label>
      <p>This key is public: anyone viewing a page can see it, which is how Google's browser keys work. Protect it in Google Cloud Console → Credentials:</p>
      <ul style="margin:0;padding-left:20px;font-size:13px;line-height:1.6;color:var(--muted)">
        <li>Enable <b>Maps JavaScript API</b> and <b>Places API (New)</b>.</li>
        <li>Application restrictions → Websites → add <b>${e(new URL('*', document.baseURI).href.replace(/\*$/, '*'))}</b></li>
        <li>API restrictions → limit to those two APIs, and set a daily quota.</li>
      </ul>
      <p class="status-msg" id="sMsg" role="status"></p>
      <div class="actions"><button class="btn btn-dark" type="button" id="sSave">Save settings</button></div>`, () => {
      $('#sSave').addEventListener('click', async () => {
        const email = $('#sEmail').value.trim();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $('#sMsg').textContent = 'Check the email address.'; return; }
        const key = $('#sKey').value.trim();
        if (key && !/^[\w-]{20,60}$/.test(key)) { $('#sMsg').textContent = "That doesn't look like a Google API key."; return; }
        $('#sMsg').textContent = 'Saving…';
        try {
          CFG = { googleMapsKey: key, adminEmail: email };
          await GH.commit([{ path: 'data/config.json', text: JSON.stringify(CFG, null, 2) + '\n' }], 'Update settings');
          dlg.close(); render(); toast('Settings saved');
        } catch (err) { $('#sMsg').textContent = "Couldn't save: " + err.message; }
      });
    });
  }

  /* ---------- go ---------- */
  if (GH.signedIn()) {
    GH.verify().then(start).catch((err) => { if (err.status === 401) GH.setToken(''); showSignin(err.status === 401 ? 'Your GitHub key expired or was revoked. Sign in again.' : "Couldn't reach GitHub: " + err.message); });
  } else showSignin();
})();
