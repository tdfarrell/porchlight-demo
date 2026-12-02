/* Porchlight admin console: create, invite and manage agents. Backend: Supabase. */
(function () {
  const e = PL.esc;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const dlg = $('#dlg'), body = $('#dlgBody');
  let AGENTS = [];
  let CFG = { googleMapsKey: '', adminEmail: '' };
  let ME = null;

  const pageUrl = (slug) => new URL(slug + '/', document.baseURI).href;
  const editUrl = (slug) => new URL('editor.html?a=' + encodeURIComponent(slug), document.baseURI).href;
  const inviteUrl = (slug, code, email) => new URL('login.html?invite=' + encodeURIComponent(slug + '.' + code) + (email ? '&email=' + encodeURIComponent(email) : ''), document.baseURI).href;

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
  function gate(title, html) {
    $('#gate').hidden = false; $('#dash').hidden = true;
    $('#gateTitle').textContent = title; $('#gateBody').innerHTML = html;
  }

  /* ---------- start ---------- */
  async function start() {
    if (!DB.ready) { gate('Not connected', '<p>The backend isn\'t configured. Check assets/config.js.</p>'); return; }
    ME = await DB.user();
    if (!ME) { location.replace(new URL('login.html?next=admin/', document.baseURI).href); return; }
    $('#who').hidden = false; $('#whoEmail').textContent = ME.email;
    if (!(await DB.isAdmin())) {
      gate('Not an admin yet', `<p>You're signed in as <b>${e(ME.email)}</b>, but this login isn't an admin. To make it one, open Supabase → SQL Editor, run this, then reload:</p>
        <pre style="background:#F4F2EE;border-radius:10px;padding:12px;font-size:12px;white-space:pre-wrap">insert into public.admins (user_id)
select id from auth.users where email = '${e(ME.email)}';</pre>`);
      return;
    }
    $('#gate').hidden = true; $('#dash').hidden = false;
    await load();
  }
  $('#signOut').addEventListener('click', async () => { await DB.signOut(); location.href = new URL('login.html', document.baseURI).href; });

  async function load() {
    $('#dashMeta').textContent = 'Loading…';
    try {
      [AGENTS, CFG] = await Promise.all([DB.listAgents(), DB.settings()]);
      render();
      checkImport();
    } catch (err) { $('#dashMeta').textContent = "Couldn't load agents: " + err.message; }
  }
  $('#refreshBtn').addEventListener('click', load);

  function fmtDate(s) { if (!s) return '—'; const d = new Date(s); return isNaN(d) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  const homesOf = (a) => ((a.profile && a.profile.homes) || []).length;

  function render() {
    const counts = { invited: 0, active: 0, disabled: 0 };
    AGENTS.forEach((a) => { counts[a.status] = (counts[a.status] || 0) + 1; });
    const n = AGENTS.length;
    $('#dashMeta').textContent = n ? `${n} ${n === 1 ? 'agent' : 'agents'} · ${counts.active} active · ${counts.invited} invited · ${counts.disabled} turned off` : 'No agents yet';
    $('#setupNote').innerHTML = (!CFG.googleMapsKey || !CFG.adminEmail) ? `<div class="card setup"><b>Finish setup</b><p>${!CFG.adminEmail ? 'Add your email so invites tell agents where to reply. ' : ''}${!CFG.googleMapsKey ? 'Add a Google Maps API key to turn on live Google reviews. ' : ''}<a href="#" id="setupLink">Open settings</a></p></div>` : '';
    const sl = $('#setupLink'); if (sl) sl.addEventListener('click', (ev) => { ev.preventDefault(); openSettings(); });
    $('#rows').innerHTML = n ? AGENTS.map((a) => `<tr>
      <td><div class="agent-cell"><span class="av" aria-hidden="true">${PL.media(a.photo) ? `<img src="${e(PL.media(a.photo))}" alt="">` : e(PL.initials(a.name))}</span><span><b>${e(a.name)}</b><small>${e(a.email || 'no email')}${a.brokerage ? ' · ' + e(a.brokerage) : ''}</small><small><a href="${e(pageUrl(a.slug))}" target="_blank" rel="noopener">/${e(a.slug)}/</a></small></span></div></td>
      <td><span class="status-pill status-${e(a.status)}" style="margin:0">${e(a.status)}</span><br><small class="muted">${a.owner_id ? 'agent has a login' : a.invited_at ? 'invited ' + e(fmtDate(a.invited_at)) : 'not invited yet'}</small></td>
      <td>${homesOf(a)}</td>
      <td>${e(fmtDate(a.updated_at || a.created_at))}</td>
      <td><div class="row-actions">
        <a class="btn btn-sm btn-dark" href="${e(editUrl(a.slug))}">Edit page</a>
        <button class="btn btn-sm" data-invite="${e(a.slug)}">${a.owner_id ? 'New invite' : 'Invite'}</button>
        <div class="menu"><button class="btn btn-sm" data-menu="${e(a.slug)}" aria-haspopup="true" aria-expanded="false">More</button></div>
      </div></td></tr>`).join('') : `<tr><td colspan="5"><div class="empty-state"><b>No agents yet.</b><p class="muted">Create your first test agent to get their page link and invite.</p><button class="btn btn-dark" id="emptyNew">+ New agent</button></div></td></tr>`;
    const en = $('#emptyNew'); if (en) en.addEventListener('click', openNew);
  }

  /* ---------- row menu ---------- */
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
    const a = AGENTS.find((x) => x.slug === btn.dataset.menu);
    if (!a) return;
    const pop = document.createElement('div');
    pop.className = 'menu-pop';
    pop.innerHTML = `
      <a href="${e(pageUrl(a.slug))}" target="_blank" rel="noopener">View live page</a>
      <button data-act="link" data-slug="${e(a.slug)}">Copy link & QR code</button>
      ${a.status === 'disabled' ? `<button data-act="active" data-slug="${e(a.slug)}">Turn page back on</button>` : `<button data-act="disabled" data-slug="${e(a.slug)}">Turn page off</button>`}
      ${a.owner_id ? `<button data-act="unlink" data-slug="${e(a.slug)}">Remove agent's access</button>` : ''}
      <button class="danger" data-act="delete" data-slug="${e(a.slug)}">Delete agent…</button>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    pop.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    const below = window.innerHeight - r.bottom;
    if (below < pop.offsetHeight + 12 && r.top > pop.offsetHeight + 12) pop.style.top = (r.top - pop.offsetHeight - 4) + 'px';
    else pop.style.top = (r.bottom + 4) + 'px';
    btn.setAttribute('aria-expanded', 'true');
    const first = pop.querySelector('a, button'); if (first) first.focus();
  }
  async function act(what, slug) {
    if (what === 'link') return openLink(slug);
    if (what === 'delete') return openDelete(slug);
    if (what === 'unlink') {
      if (!confirm("Remove this agent's login from their page? They won't be able to edit it until you send a new invite.")) return;
      try { await DB.updateAgent(slug, { owner_id: null }); toast('Access removed'); load(); } catch (err) { toast("Couldn't update: " + err.message); }
      return;
    }
    if (what === 'active' || what === 'disabled') {
      try { await DB.updateAgent(slug, { status: what }); toast(what === 'disabled' ? 'Page turned off' : 'Page is on'); load(); } catch (err) { toast("Couldn't update: " + err.message); }
    }
  }

  /* ---------- create ---------- */
  $('#newBtn').addEventListener('click', openNew);
  function openNew() {
    openDlg('New agent', `
      <p>Creates the agent's page right away. Then send them an invite so they can sign in and finish it, or fill it in yourself.</p>
      <label class="field">Full name<input id="nName" autocomplete="off" placeholder="e.g. Chris Morgan"></label>
      <label class="field">Email<input id="nEmail" type="email" autocomplete="off" placeholder="agent@brokerage.com"></label>
      <label class="field">Brokerage<input id="nBrok" autocomplete="off" placeholder="e.g. Shoreline Realty Group"></label>
      <label class="field">Page address<input id="nSlug" autocomplete="off" placeholder="chris-morgan"></label>
      <p id="nUrl" class="muted"></p>
      <div class="field">Profile photo (optional)
        <div class="headshot"><div class="av-lg" id="nPrev">?</div><label class="btn btn-sm file-btn">Choose photo<input type="file" id="nPhoto" accept="image/*"></label></div>
      </div>
      <p class="status-msg" id="nMsg" role="status"></p>
      <div class="actions"><button class="btn" type="button" id="nCancel">Cancel</button><button class="btn btn-dark" type="button" id="nSave">Create agent</button></div>`, () => {
      let touched = false, photoBlob = null, photoBusy = false;
      const upd = () => { $('#nUrl').textContent = 'Page: ' + pageUrl(PL.slugify($('#nSlug').value) || 'name'); };
      $('#nName').addEventListener('input', () => { if (!touched) $('#nSlug').value = PL.slugify($('#nName').value); if (!photoBlob) $('#nPrev').textContent = PL.initials($('#nName').value); upd(); });
      $('#nSlug').addEventListener('input', () => { touched = true; upd(); });
      $('#nPhoto').addEventListener('change', async (ev) => {
        const f = ev.target.files && ev.target.files[0];
        if (!f) return;
        photoBusy = true;
        try { photoBlob = await shrink(f, 600, 0.85); $('#nPrev').innerHTML = `<img src="${e(URL.createObjectURL(photoBlob))}" alt="">`; }
        catch (err) { $('#nMsg').textContent = "That photo couldn't be read. Try a JPG or PNG."; }
        photoBusy = false;
      });
      upd();
      $('#nCancel').addEventListener('click', () => dlg.close());
      $('#nSave').addEventListener('click', async () => {
        const name = $('#nName').value.trim(), email = $('#nEmail').value.trim(), brokerage = $('#nBrok').value.trim();
        const slug = PL.slugify($('#nSlug').value);
        const msg = $('#nMsg');
        if (photoBusy) { msg.textContent = 'Still preparing the photo…'; return; }
        if (!name) { msg.textContent = 'Add the agent\'s name.'; return; }
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Check the email address.'; return; }
        if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) { msg.textContent = 'The page address needs 3–40 letters, numbers or dashes.'; return; }
        if (PL.RESERVED.includes(slug)) { msg.textContent = '“' + slug + '” is reserved. Try another.'; return; }
        msg.textContent = 'Creating…'; $('#nSave').disabled = true;
        try {
          const profile = PL.blank({ slug, name, email, brokerage });
          let photo = null;
          if (photoBlob) photo = await DB.upload(slug + '/headshot-' + Date.now().toString(36) + '.jpg', photoBlob);
          profile.agent.photo = photo || '';
          await DB.createAgent({ slug, name, email: email || null, brokerage: brokerage || null, photo, status: 'invited', profile });
          await load();
          openDlg('Agent created', `<p><b>${e(name)}</b>'s page is live now (it's mostly empty until it's filled in).</p>
            <div class="copy-row"><input readonly value="${e(pageUrl(slug))}" aria-label="Page link" style="height:44px;padding:0 12px;border-radius:10px;border:1px solid #C9C3B7"><button class="btn btn-sm" id="cp1" type="button">Copy</button></div>
            <p>Next: send the invite so ${e(name.split(' ')[0])} can sign in and add their photo, video, homes and reviews. You can also fill things in yourself first.</p>
            <div class="actions"><a class="btn" href="${e(editUrl(slug))}">Open editor</a><button class="btn btn-dark" type="button" id="goInv">Send invite</button></div>`, () => {
            $('#cp1').addEventListener('click', () => copy(pageUrl(slug)));
            $('#goInv').addEventListener('click', () => openInvite(slug));
          });
        } catch (err) { msg.textContent = "Couldn't create the agent: " + err.message; $('#nSave').disabled = false; }
      });
    });
    setTimeout(() => $('#nName').focus(), 30);
  }

  /* ---------- invite ---------- */
  async function openInvite(slug) {
    const a = AGENTS.find((x) => x.slug === slug);
    if (!a) return;
    openDlg('Invite ' + a.name, '<p>Creating a private invite link…</p>');
    let code;
    try { code = await DB.newInvite(slug); } catch (err) { body.innerHTML = `<p>Couldn't create an invite: ${e(err.message)}</p>`; return; }
    const link = inviteUrl(slug, code, a.email);
    const first = String(a.name).split(' ')[0];
    const subject = 'Set up your Porchlight page';
    const text = `Hi ${first},

Thanks for helping test Porchlight, a digital business card built for Connecticut agents.

Your page is here:
${pageUrl(slug)}

Use this private link to create your login and edit it yourself:
${link}

Once you're in, you can:
- Add your headshot, contact info and bio
- Upload a short video hello (under a minute, filmed on your phone is perfect)
- Add your sold, active and coming-soon homes (type the address and it checks Connecticut's sales records)
- Link your Google reviews and your Zillow, Homes.com and Realtor.com profiles
- See who signs in at your open houses

The invite link works once and expires in 30 days. After that, sign in at ${new URL('login.html', document.baseURI).href}
${CFG.adminEmail ? '\nQuestions? Reply here or email ' + CFG.adminEmail + '.\n' : ''}
Thanks!`;
    openDlg('Invite ' + a.name, `
      ${a.owner_id ? '<p><b>Heads up:</b> this agent already has a login. If they use this new link with a different login, it replaces their old one.</p>' : ''}
      <p>Send this from your own email. The link lets them create a login that can edit only their page.</p>
      <div class="copy-row"><input readonly value="${e(link)}" aria-label="Invite link" style="height:44px;padding:0 12px;border-radius:10px;border:1px solid #C9C3B7"><button class="btn btn-sm" id="iCopyLink" type="button">Copy link</button></div>
      <label class="field">To<input id="iTo" type="email" value="${e(a.email || '')}"></label>
      <label class="field">Message<textarea id="iBody" style="min-height:300px">${e(text)}</textarea></label>
      <div class="actions"><button class="btn" type="button" id="iCopy">Copy message</button><button class="btn btn-dark" type="button" id="iSend">Open in email app</button></div>`, () => {
      $('#iCopyLink').addEventListener('click', () => copy(link));
      $('#iCopy').addEventListener('click', () => copy($('#iBody').value));
      $('#iSend').addEventListener('click', async () => {
        const to = $('#iTo').value.trim();
        location.href = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent($('#iBody').value);
        try { await DB.updateAgent(slug, { invited_at: new Date().toISOString(), email: to || a.email }); load(); } catch (err) { /* the email still opened */ }
        dlg.close();
      });
    });
  }

  /* ---------- link + QR ---------- */
  function openLink(slug) {
    const url = pageUrl(slug);
    let svg = '';
    try { const qr = qrcode(0, 'M'); qr.addData(url); qr.make(); svg = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch (err) { svg = '<p class="muted">QR code couldn\'t be made.</p>'; }
    openDlg('Page link', `
      <div class="copy-row"><input readonly value="${e(url)}" aria-label="Page link" style="height:44px;padding:0 12px;border-radius:10px;border:1px solid #C9C3B7"><button class="btn btn-sm" id="lCopy" type="button">Copy</button></div>
      <div class="qr-box" id="qrBox">${svg}</div>
      <p>Write this link to an NFC card or sticker with a free app like NFC Tools, or print the QR code.</p>
      <div class="actions"><button class="btn" id="qrDl" type="button">Download QR (SVG)</button></div>`, () => {
      $('#lCopy').addEventListener('click', () => copy(url));
      $('#qrDl').addEventListener('click', () => {
        const s = $('#qrBox svg'); if (!s) return;
        const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([s.outerHTML], { type: 'image/svg+xml' })); link.download = slug + '-qr.svg';
        document.body.appendChild(link); link.click(); link.remove();
      });
    });
  }
  function copy(text) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Copied'), () => toast('Copy failed. Select the text and copy it.'));
  }

  /* ---------- delete ---------- */
  function openDelete(slug) {
    const a = AGENTS.find((x) => x.slug === slug);
    if (!a) return;
    openDlg('Delete ' + a.name, `
      <p>This permanently deletes ${e(a.name)}'s page, photos, video and open house sign-ins. Their link stops working. Their login stays but can't edit anything.</p>
      <label class="field">Type <b>${e(slug)}</b> to confirm<input id="dConf" autocomplete="off"></label>
      <p class="status-msg" id="dMsg" role="status"></p>
      <div class="actions"><button class="btn" type="button" id="dCancel">Cancel</button><button class="btn btn-dark" type="button" id="dGo" style="background:#B42318;border-color:#B42318">Delete agent</button></div>`, () => {
      $('#dCancel').addEventListener('click', () => dlg.close());
      $('#dGo').addEventListener('click', async () => {
        if ($('#dConf').value.trim() !== slug) { $('#dMsg').textContent = 'Type the page address exactly to confirm.'; return; }
        $('#dMsg').textContent = 'Deleting…'; $('#dGo').disabled = true;
        try {
          const files = await DB.listAll(slug).catch(() => []);
          if (files.length) await DB.removeFiles(files);
          await DB.deleteAgent(slug);
          dlg.close(); toast(a.name + ' deleted'); load();
        } catch (err) { $('#dMsg').textContent = "Couldn't delete: " + err.message; $('#dGo').disabled = false; }
      });
    });
  }

  /* ---------- settings ---------- */
  $('#settingsBtn').addEventListener('click', openSettings);
  function openSettings() {
    openDlg('Settings', `
      <label class="field">Your email (shown in invites for questions)<input id="sEmail" type="email" value="${e(CFG.adminEmail)}"></label>
      <label class="field">Google Maps API key (for live Google reviews)<input id="sKey" autocomplete="off" value="${e(CFG.googleMapsKey)}" placeholder="AIza..."></label>
      <p>This key is public: anyone viewing a page can see it, which is how Google's browser keys work. Protect it in Google Cloud Console → Credentials:</p>
      <ul style="margin:0;padding-left:20px;font-size:13px;line-height:1.6;color:var(--muted)">
        <li>Enable <b>Maps JavaScript API</b> and <b>Places API (New)</b>.</li>
        <li>Application restrictions → Websites → add <b>${e(new URL('*', document.baseURI).href)}</b></li>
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
        try { CFG = { googleMapsKey: key, adminEmail: email }; await DB.saveSettings(CFG); dlg.close(); render(); toast('Settings saved'); }
        catch (err) { $('#sMsg').textContent = "Couldn't save: " + err.message; }
      });
    });
  }

  /* ---------- import agents saved in the GitHub repo by the earlier prototype ---------- */
  let LEGACY = [];
  async function checkImport() {
    $('#importNote').innerHTML = '';
    try {
      const res = await fetch(new URL('data/agents.json', document.baseURI).href, { cache: 'no-cache' });
      if (!res.ok) return;
      const idx = await res.json();
      LEGACY = (idx.agents || []).filter((a) => !AGENTS.some((x) => x.slug === a.slug));
      if (!LEGACY.length) return;
      $('#importNote').innerHTML = `<div class="card setup"><b>${LEGACY.length} ${LEGACY.length === 1 ? 'agent' : 'agents'} from the GitHub version</b><p>${LEGACY.map((a) => e(a.name)).join(', ')} ${LEGACY.length === 1 ? 'was' : 'were'} saved in the repo before the backend existed. Import to manage ${LEGACY.length === 1 ? 'it' : 'them'} here. Photos and videos stay where they are. <a href="#" id="impGo">Import now</a></p></div>`;
      $('#impGo').addEventListener('click', async (ev) => {
        ev.preventDefault();
        $('#impGo').textContent = 'Importing…';
        let ok = 0;
        for (const a of LEGACY) {
          try {
            const r = await fetch(new URL('data/agents/' + a.slug + '/profile.json', document.baseURI).href, { cache: 'no-cache' });
            if (!r.ok) continue;
            const p = PL.normalize(await r.json());
            await DB.createAgent({ slug: a.slug, name: p.agent.name || a.name, email: p.agent.email || a.email || null, brokerage: p.agent.brokerage || a.brokerage || null, photo: p.agent.photo || null, status: p.status === 'disabled' ? 'disabled' : 'invited', profile: p });
            ok++;
          } catch (err) { /* skip this one */ }
        }
        toast('Imported ' + ok + ' of ' + LEGACY.length);
        load();
      });
    } catch (err) { /* no legacy data */ }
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

  start().catch((err) => gate('Something went wrong', `<p>${e(err.message)}</p>`));
})();
