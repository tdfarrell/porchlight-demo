/* Porchlight editor.
   Demo mode (editor.html): saves to this browser.
   Live mode (editor.html?a=<slug>): signed-in agent or admin edits the page in Supabase; uploads go to storage media/<slug>/. */
(function () {
  const e = PL.esc;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const params = new URLSearchParams(location.search);
  const SLUG = (params.get('a') || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const LIVE = !!SLUG;
  const VIDEO_WARN = 25 * 1024 * 1024, VIDEO_MAX = 50 * 1024 * 1024;

  let S = null;                 // working state
  let CFG = { googleMapsKey: '', adminEmail: '' };
  const pending = {};           // path -> Blob (uploads not yet published)
  const blobUrls = {};          // path -> object URL for previews
  const toDelete = new Set();   // repo paths to remove on publish
  let dirty = false, busy = false;
  let IS_ADMIN = false;
  let LEADS = [];

  const dlg = $('#dlg'), body = $('#dlgBody');
  const preview = $('#preview'), deskFrame = $('#deskFrame');

  /* ---------------- boot ---------------- */
  async function boot() {
    if (!LIVE) {
      S = PL.load();
      preview.src = 'profile.html';
      renderAll();
      return;
    }
    const pageHref = SLUG + '/';
    $('#topBar').innerHTML = `Live agent page · <a href="${e(pageHref)}" target="_blank" rel="noopener">${e(location.host + location.pathname.replace(/editor\.html$/, '') + pageHref)}</a>`;
    $('#resetBtn').hidden = true;
    $('#publishBar').hidden = false;
    $('#viewLive').href = pageHref;
    if (!DB.ready) { gate('The site\'s backend isn\'t connected yet.'); return; }
    let user;
    try { user = await DB.user(); } catch (err) { user = null; }
    if (!user) { location.replace('login.html?next=' + encodeURIComponent('editor.html?a=' + SLUG)); return; }
    $('#navSignOut').hidden = false;
    try {
      const [row, admin, cfg] = await Promise.all([DB.getAgent(SLUG), DB.isAdmin(), DB.settings().catch(() => ({}))]);
      IS_ADMIN = admin;
      if (!row) { gate(admin ? 'There\'s no agent at “' + SLUG + '”. Create it from the admin page.' : 'This page doesn\'t exist, or you don\'t have access to it.'); return; }
      if (row.owner_id !== user.id && !admin) { gate('Your login (' + user.email + ') doesn\'t have access to this page. Use the invite link you were sent, or sign in with a different account.'); return; }
      S = PL.normalize(Object.assign({}, row.profile || {}, { slug: SLUG, status: row.status }));
      if (!S.agent.name) S.agent.name = row.name;
      if (!S.agent.email && row.email) S.agent.email = row.email;
      if (!S.agent.brokerage && row.brokerage) S.agent.brokerage = row.brokerage;
      CFG = Object.assign(CFG, cfg || {});
    } catch (err) { gate("Couldn't load this page: " + err.message); return; }
    $('#navAdmin').hidden = !IS_ADMIN;
    preview.src = 'profile.html?preview=1';
    renderAll();
    setPublish();
    loadLeads();
  }
  function gate(msg) { $('#gateMsg').textContent = msg; $('#gate').hidden = false; }

  window.addEventListener('message', (ev) => {
    if (ev.origin !== location.origin || !ev.data || ev.data.type !== 'pl-ready') return;
    sendState(ev.source);
  });
  function sendState(win) {
    if (!LIVE || !S) return;
    const msg = { type: 'pl-state', state: S, overrides: blobUrls, config: CFG };
    [win || null, preview.contentWindow, deskFrame.getAttribute('src') ? deskFrame.contentWindow : null].filter(Boolean).forEach((w) => { try { w.postMessage(msg, location.origin); } catch (err) { /* ignore */ } });
  }

  /* ---------------- saving ---------------- */
  function changed(msg) {
    if (LIVE) {
      dirty = true; setPublish(); sendState();
    } else {
      if (!PL.save(S)) toast('This browser is out of space for the demo. Try removing photos.');
      [preview, deskFrame].forEach((fr) => { if (fr.getAttribute('src')) try { fr.contentWindow.postMessage('pl-refresh', location.origin); } catch (err) { /* ignore */ } });
    }
    renderAll();
    if (msg) toast(msg);
  }
  function setPublish(text) {
    if (!LIVE) return;
    const bar = $('#publishBar'), btn = $('#publishBtn');
    bar.classList.toggle('dirty', dirty && !busy);
    bar.classList.toggle('busy', busy);
    btn.disabled = !dirty || busy;
    $('#publishMsg').textContent = text || (busy ? 'Publishing…' : dirty ? 'You have unpublished changes' : 'All changes published');
  }
  $('#publishBtn').addEventListener('click', publish);
  async function publish() {
    if (!LIVE || busy || !dirty) return;
    busy = true; setPublish();
    try {
      const used = usedMedia();
      const ups = Object.keys(pending).filter((u) => used.has(u));
      for (let i = 0; i < ups.length; i++) {
        setPublish('Uploading ' + (i + 1) + ' of ' + ups.length + '…');
        await DB.upload(pending[ups[i]].path, pending[ups[i]].blob);
      }
      setPublish('Saving…');
      S.updated = new Date().toISOString();
      const a = S.agent;
      await DB.updateAgent(SLUG, { profile: S, name: a.name || SLUG, email: a.email || null, brokerage: a.brokerage || null, photo: a.photo || null });
      const gone = Array.from(toDelete).filter((u) => !used.has(u)).map((u) => DB.pathFromUrl(u)).filter(Boolean);
      if (gone.length) await DB.removeFiles(gone).catch(() => {});
      Object.keys(pending).forEach((k) => delete pending[k]);
      toDelete.clear();
      dirty = false; busy = false;
      setPublish('Published · your page is live');
      toast('Published');
    } catch (err) {
      busy = false; dirty = true; setPublish('Publish failed: ' + err.message);
    }
  }
  function usedMedia() {
    const s = new Set();
    if (S.agent.photo) s.add(S.agent.photo);
    if (S.video.file) s.add(S.video.file);
    S.homes.forEach((h) => (h.photos || []).forEach((p) => s.add(p)));
    return s;
  }
  window.addEventListener('beforeunload', (ev) => { if (LIVE && dirty) { ev.preventDefault(); ev.returnValue = ''; } });

  /* Store an upload. Live: queue for the repo. Demo: inline data URL (images only). */
  async function addUpload(blob, path) {
    if (LIVE) {
      const storagePath = path.replace(/^media\//, '');
      const url = DB.publicUrl(storagePath);
      pending[url] = { path: storagePath, blob };
      blobUrls[url] = URL.createObjectURL(blob);
      return url;
    }
    return await blobToDataUrl(blob);
  }
  function dropMedia(url) {
    if (!url) return;
    if (pending[url]) { delete pending[url]; URL.revokeObjectURL(blobUrls[url]); delete blobUrls[url]; return; }
    if (LIVE && DB.pathFromUrl(url)) toDelete.add(url);
  }
  function mediaSrc(p) { return blobUrls[p] || PL.media(p); }

  function toast(msg) {
    $$('.toast').forEach((x) => x.remove());
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2800);
  }

  /* ---------------- main screen ---------------- */
  const META = {
    contact: { ico: 'Tel', sub: () => [S.agent.phone, S.agent.email].filter(Boolean).join(' · ') || 'Add a phone and email', edit: 'profile' },
    video: { ico: 'Vid', isNew: true, sub: () => S.video.file ? 'Uploaded video' : PL.videoEmbed(S.video.url) ? 'Video link' : 'No video yet', edit: 'video' },
    reviews: { ico: 'G', isNew: true, sub: () => { const g = S.reviews.google; const z = S.reviews.zillow; return [g.mode === 'places' ? 'Google live: ' + (g.placeName || 'not picked') : g.mode === 'manual' ? `Google ${g.rating || '–'}★ (manual)` : g.mode === 'sample' ? 'Sample Google reviews' : 'Google off', z.rating || z.url ? 'Zillow linked' : ''].filter(Boolean).join(' · '); }, edit: 'reviews' },
    portals: { ico: 'Z', isNew: true, sub: () => ['zillow', 'homes', 'realtor'].filter((k) => PL.safeUrl(S.portals[k])).length + ' of 3 profiles linked', edit: 'portals' },
    homes: { ico: 'Map', isNew: true, sub: () => `${S.homes.length} ${S.homes.length === 1 ? 'home' : 'homes'} · ${S.map.showSearch ? 'search on' : 'search off'} · ${S.map.showMap ? 'map on' : 'list only'}`, edit: 'map' },
    about: { ico: 'Me', sub: () => (S.agent.bio || 'No bio yet').slice(0, 70), edit: 'profile' },
    openhouse: { ico: 'In', sub: () => LIVE ? `${LEADS.length} sign-ins` : `${(S.leads || []).length} sign-ins`, edit: 'leads' }
  };

  function renderAll() {
    const a = S.agent;
    $('#navName').textContent = a.name || SLUG;
    const photo = mediaSrc(a.photo);
    $('#navAv').innerHTML = photo ? `<img src="${e(photo)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : e(PL.initials(a.name));
    $('#navSub').textContent = LIVE ? 'Live page' : 'Demo';
    $('#profIco').innerHTML = photo ? `<img src="${e(photo)}" alt="">` : e(PL.initials(a.name));
    $('#quickPhotoTxt').textContent = photo ? 'Change photo' : 'Add photo';
    $('#profSub').textContent = photo ? 'Photo, name, title, brokerage, stats, bio' : 'No photo yet: initials show instead';
    $('#pageTitle').innerHTML = LIVE ? `${e(a.name || SLUG)}<span class="status-pill status-${e(S.status)}">${e(S.status)}</span>` : 'Your page';
    $('#pageMeta').textContent = LIVE ? `${SLUG}/ · ${S.homes.length} ${S.homes.length === 1 ? 'home' : 'homes'} · ${a.brokerage || 'no brokerage yet'}` : `porchlight.app/jordan · ${S.homes.length} homes · ${(S.leads || []).length} open house sign-ins`;

    $('#blocks').innerHTML = S.sections.map((s, i) => {
      const m = META[s.id];
      return `<div class="card block${s.on ? '' : ' off'}">
        <div class="arrows"><button data-up="${i}" aria-label="Move ${e(s.label)} up" ${i === 0 ? 'disabled' : ''}>▲</button><button data-down="${i}" aria-label="Move ${e(s.label)} down" ${i === S.sections.length - 1 ? 'disabled' : ''}>▼</button></div>
        <span class="ico${m.isNew ? ' new' : ''}">${m.ico}</span>
        <span class="grow"><b>${e(s.label)}${m.isNew ? '<span class="badge-new">NEW</span>' : ''}</b><small>${e(m.sub())}</small></span>
        <button class="mini-switch" role="switch" aria-checked="${s.on}" aria-label="Show ${e(s.label)}" data-toggle="${i}"></button>
        <button class="btn btn-sm" data-edit="${m.edit}">Edit</button>
      </div>`;
    }).join('');

    $('#propList').innerHTML = S.homes.length ? S.homes.map((h) => {
      const ph = mediaSrc((h.photos || [])[0]);
      return `<div class="card block">
      <span class="ico" style="background:${PL.statusColor[h.status]};color:${PL.statusText[h.status]};overflow:hidden">${ph ? `<img src="${e(ph)}" alt="" style="width:100%;height:100%;object-fit:cover">` : (h.status === 'soon' ? 'CS' : (PL.statusLabel[h.status] || '?')[0])}</span>
      <span class="grow"><b>${e(h.address)}, ${e(h.town)}</b><small>${PL.statusLabel[h.status] || ''} · ${e(PL.money(h.price)) || 'no price'}${h.verified ? ' · verified CT record' : ''}${(h.photos || []).length ? ' · ' + h.photos.length + ' photo' + (h.photos.length > 1 ? 's' : '') : ''}</small></span>
      <button class="btn btn-sm" data-edithome="${e(h.id)}">Edit</button>
      <button class="btn btn-sm" data-delhome="${e(h.id)}" aria-label="Remove ${e(h.address)}">Remove</button>
    </div>`;
    }).join('') : '<div class="card empty">No properties yet. Add one to put it on the map.</div>';

    if (LIVE) {
      $('#leadCount').textContent = LEADS.length ? LEADS.length + ' total' : '';
      $('#leadList').innerHTML = LEADS.length ? LEADS.slice(0, 50).map((l) => `<div class="card block"><span class="ico">In</span><span class="grow"><b>${e(l.name)}</b><small>${e(l.contact)}${l.home ? ' · ' + e(l.home) : ''} · ${e(new Date(l.created_at).toLocaleString())}</small></span><button class="btn btn-sm" data-dellead="${e(l.id)}" aria-label="Delete sign-in from ${e(l.name)}">Delete</button></div>`).join('') : '<div class="card empty">No sign-ins yet. They appear here when visitors use the open house form on your page.</div>';
    } else {
      const leads = S.leads || [];
      $('#leadCount').textContent = leads.length ? leads.length + ' total' : '';
      $('#leadList').innerHTML = leads.length ? leads.slice(0, 20).map((l) => `<div class="card block"><span class="ico">In</span><span class="grow"><b>${e(l.name)}</b><small>${e(l.contact)}${l.home ? ' · ' + e(l.home) : ''} · ${e(new Date(l.at).toLocaleString())}</small></span></div>`).join('') : '<div class="card empty">No sign-ins yet. Try the open house form on the client page.</div>';
    }
  }

  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('button');
    if (!t || !S) return;
    if (t.dataset.up) { const i = +t.dataset.up; [S.sections[i - 1], S.sections[i]] = [S.sections[i], S.sections[i - 1]]; changed(); }
    else if (t.dataset.down) { const i = +t.dataset.down; [S.sections[i + 1], S.sections[i]] = [S.sections[i], S.sections[i + 1]]; changed(); }
    else if (t.dataset.toggle) { const s = S.sections[+t.dataset.toggle]; s.on = !s.on; changed((s.on ? 'Showing ' : 'Hiding ') + s.label); }
    else if (t.dataset.edit) open(t.dataset.edit);
    else if (t.dataset.edithome) open('property', t.dataset.edithome);
    else if (t.dataset.delhome) {
      const h = S.homes.find((x) => x.id === t.dataset.delhome);
      if (!h || !confirm('Remove ' + h.address + ' from the page?')) return;
      (h.photos || []).forEach(dropMedia);
      S.homes = S.homes.filter((x) => x !== h);
      changed('Property removed');
    }
  });
  $('#quickPhoto').addEventListener('change', async (ev) => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!f || !S) return;
    try {
      const blob = await shrink(f, 600, 0.85);
      const p = await addUpload(blob, `media/${SLUG}/headshot-${stamp()}.jpg`);
      dropMedia(S.agent.photo);
      S.agent.photo = p;
      changed(LIVE ? 'Photo added. Publish to put it live.' : 'Photo added');
    } catch (err) { toast("That photo couldn't be read. Try a JPG or PNG."); }
  });
  async function loadLeads() {
    try { LEADS = await DB.leads(SLUG); renderAll(); } catch (err) { /* leave empty */ }
  }
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-dellead]');
    if (!b || !confirm('Delete this sign-in?')) return;
    try { await DB.deleteLead(+b.dataset.dellead); LEADS = LEADS.filter((l) => String(l.id) !== b.dataset.dellead); renderAll(); toast('Sign-in deleted'); }
    catch (err) { toast("Couldn't delete: " + err.message); }
  });
  $('#navSignOut').addEventListener('click', async (ev) => {
    ev.preventDefault();
    if (dirty && !confirm('You have unpublished changes. Sign out anyway?')) return;
    dirty = false;
    await DB.signOut(); location.href = 'login.html';
  });
  $('#addContentBtn').addEventListener('click', () => open('types'));
  $('#quickAdd').addEventListener('click', () => open('property'));
  $('#addProp2').addEventListener('click', () => open('property'));
  $('#resetBtn').addEventListener('click', () => { if (confirm('Reset the demo to its sample data?')) { PL.reset(); S = PL.load(); changed('Demo reset'); } });
  $('#dlgClose').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
  window.addEventListener('storage', (ev) => { if (!LIVE && ev.key === PL_KEY) { S = PL.load(); renderAll(); } });

  /* ---------------- desktop preview ---------------- */
  const deskDlg = $('#deskDlg'), stage = $('#deskStage');
  function fitDesk() {
    const w = Math.max(1280, stage.clientWidth);
    const scale = stage.clientWidth / w;
    deskFrame.style.width = w + 'px';
    deskFrame.style.transform = `scale(${scale})`;
    deskFrame.style.height = Math.ceil(stage.clientHeight / scale) + 'px';
  }
  function setPv(desk) { $('#pvPhone').setAttribute('aria-pressed', String(!desk)); $('#pvDesk').setAttribute('aria-pressed', String(desk)); }
  $('#pvDesk').addEventListener('click', () => {
    $('#deskUrl').textContent = LIVE ? location.host + location.pathname.replace(/editor\.html$/, '') + SLUG + '/' : 'porchlight.app/jordan';
    if (!deskFrame.getAttribute('src')) deskFrame.src = LIVE ? 'profile.html?preview=1' : 'profile.html';
    else if (LIVE) sendState(); else deskFrame.contentWindow.postMessage('pl-refresh', location.origin);
    deskDlg.showModal(); setPv(true); requestAnimationFrame(fitDesk);
  });
  $('#pvPhone').addEventListener('click', () => { if (deskDlg.open) deskDlg.close(); setPv(false); });
  $('#deskClose').addEventListener('click', () => deskDlg.close());
  deskDlg.addEventListener('close', () => setPv(false));
  if (window.ResizeObserver) new ResizeObserver(() => { if (deskDlg.open) fitDesk(); }).observe(stage);

  /* ---------------- dialog helpers ---------------- */
  function switchHtml(id, label, sub, on) {
    return `<button type="button" class="switch" role="switch" aria-checked="${!!on}" data-sw="${id}"><span><b style="font-size:14px">${e(label)}</b><small>${e(sub)}</small></span><span class="track"></span></button>`;
  }
  function wireSwitches(root) { $$('[data-sw]', root).forEach((b) => b.addEventListener('click', () => b.setAttribute('aria-checked', String(b.getAttribute('aria-checked') !== 'true')))); }
  function swVal(id) { return $(`[data-sw="${id}"]`, body).getAttribute('aria-checked') === 'true'; }
  function segHtml(name, opts, val) {
    return `<div class="seg" style="grid-template-columns:repeat(${opts.length},minmax(0,1fr))" role="group" data-seg="${name}">${opts.map(([v, l]) => `<button type="button" data-v="${e(v)}" aria-pressed="${String(v) === String(val)}">${e(l)}</button>`).join('')}</div>`;
  }
  function wireSegs(root, onChange) {
    $$('[data-seg]', root).forEach((g) => $$('button', g).forEach((b) => b.addEventListener('click', () => {
      $$('button', g).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      if (onChange) onChange(g.dataset.seg, b.dataset.v);
    })));
  }
  function segVal(name) { const b = $(`[data-seg="${name}"] [aria-pressed="true"]`, body); return b ? b.dataset.v : null; }
  const stamp = () => Date.now().toString(36);

  /* ---------------- panels ---------------- */
  const panels = {
    types: {
      title: 'Add content',
      html: () => [
        ['property', 'Add', 'Add a property', 'Address in, sale details from CT records, your photos', true],
        ['video', 'Vid', 'Video message', 'Upload a short video or link YouTube/Vimeo', true],
        ['reviews', 'G', 'Google & Zillow reviews', 'Live Google reviews or your rating and links', true],
        ['portals', 'Z', 'Portal profiles', 'Zillow, Homes.com and Realtor.com links', true],
        ['map', 'Map', 'Property map', 'Searchable, filterable map of your homes', true],
        ['profile', 'Me', 'Profile, headshot & contact', 'Photo, bio, phone, email, license', false],
        ['leads', 'In', 'Open house sign-ins', 'See who signed in at your open houses', false]
      ].map(([k, ico, n, d, isNew]) => `<button class="type-btn" data-go="${k}"><span class="ico${isNew ? ' new' : ''}">${ico}</span><span style="flex:1"><b>${e(n)}</b><small>${e(d)}</small></span>${isNew ? '<span class="badge-new">NEW</span>' : ''}</button>`).join(''),
      wire: () => $$('[data-go]', body).forEach((b) => b.addEventListener('click', () => open(b.dataset.go)))
    },

    property: {
      title: (id) => id ? 'Edit property' : 'Add a property',
      html: (id) => {
        const h = S.homes.find((x) => x.id === id) || { status: 'sold', side: 'Listing side', photos: [] };
        const v = (k) => e(h[k] ?? '');
        return `
        <p>Type the street address and town, then look it up. We search Connecticut's public real estate sales records (the state's data lags by several months). No match? Fill in the details yourself.</p>
        <div class="lookup">
          <label class="field">Street address<input id="pAddr" placeholder="e.g. 14 Saltmarsh Ln" autocomplete="off" value="${v('address')}"></label>
          <label class="field" style="flex:0 1 160px">Town<input id="pTown" placeholder="e.g. Guilford" autocomplete="off" value="${v('town')}"></label>
          <button class="btn btn-dark" id="pLook" type="button">Look up</button>
        </div>
        <div id="pMatches">${h.verified ? '<div class="match"><b style="font-size:13px;color:var(--green)">Verified against CT public sales record</b></div>' : ''}</div>
        <div class="field">Status${segHtml('status', [['sold', 'Sold'], ['active', 'Active'], ['soon', 'Coming Soon']], h.status)}</div>
        <div id="pSide" class="field" ${h.status === 'sold' ? '' : 'hidden'}>Which side did you represent?${segHtml('side', [['Listing side', 'Listing side'], ['Buyer side', 'Buyer side'], ['Both sides', 'Both']], h.side || 'Listing side')}</div>
        <label class="note-warn" id="pSoon" ${h.status === 'soon' ? '' : 'hidden'}><input type="checkbox" id="pSoonOk" ${h.status === 'soon' ? 'checked' : ''}><span>I have a signed listing agreement and a SmartMLS Coming Soon Addendum. This home will show "Coming Soon" with no showings until it goes active.</span></label>
        <div class="grid2">
          <label class="field"><span id="pPriceLbl">${h.status === 'sold' ? 'Sale price' : 'List price'}</span><input id="pPrice" inputmode="numeric" placeholder="$" value="${v('price')}"></label>
          <label class="field"><span id="pDateLbl">${h.status === 'sold' ? 'Sale date' : h.status === 'soon' ? 'Goes active on' : 'Listed on'}</span><input id="pDate" type="date" value="${v('date')}"></label>
        </div>
        <div class="grid3">
          <label class="field">Beds<input id="pBeds" inputmode="decimal" value="${v('beds')}"></label>
          <label class="field">Baths<input id="pBaths" inputmode="decimal" value="${v('baths')}"></label>
          <label class="field">Sq ft<input id="pSqft" inputmode="numeric" value="${v('sqft')}"></label>
        </div>
        <label class="field">Listing page link (optional)<input id="pLink" type="url" placeholder="https://yourbrokerage.com/listing/..." value="${v('link')}"></label>
        <label class="field">Short note (optional)<input id="pNote" placeholder="e.g. Open house Sun 1–3 PM" maxlength="60" value="${v('note')}"></label>
        <div class="drop">
          <b>Photos (up to 8)</b>
          <span class="muted">Only photos you took or have permission to use. The first photo is the cover.</span>
          <div class="photos" id="pPhotos"></div>
          <label class="btn btn-sm file-btn">Add photos<input type="file" id="pPhoto" accept="image/*" multiple></label>
        </div>
        <p class="status-msg" id="pMsg" role="status"></p>
        <div class="actions"><button class="btn" id="pCancel" type="button">Cancel</button><button class="btn btn-primary" id="pSave" type="button">${id ? 'Save property' : 'Add to my map'}</button></div>`;
      },
      wire: (id) => {
        const existing = S.homes.find((x) => x.id === id);
        const homeId = existing ? existing.id : 'h' + stamp();
        const found = { verified: existing ? !!existing.verified : false, lat: existing ? existing.lat : null, lng: existing ? existing.lng : null, addrKey: existing ? (existing.address + '|' + existing.town).toLowerCase() : '' };
        let photos = existing ? [...(existing.photos || [])] : [];
        const added = [];
        const msg = $('#pMsg', body);
        const drawPhotos = () => {
          $('#pPhotos', body).innerHTML = photos.map((p, i) => `<figure><img src="${e(mediaSrc(p))}" alt="Photo ${i + 1}"><button type="button" data-rm="${i}" aria-label="Remove photo ${i + 1}">×</button></figure>`).join('');
          $$('[data-rm]', body).forEach((b) => b.addEventListener('click', () => { const p = photos.splice(+b.dataset.rm, 1)[0]; if (added.includes(p)) dropMedia(p); drawPhotos(); }));
        };
        drawPhotos();
        const updStatus = (st) => {
          $('#pSide', body).hidden = st !== 'sold';
          $('#pSoon', body).hidden = st !== 'soon';
          $('#pPriceLbl', body).textContent = st === 'sold' ? 'Sale price' : 'List price';
          $('#pDateLbl', body).textContent = st === 'sold' ? 'Sale date' : st === 'soon' ? 'Goes active on' : 'Listed on';
        };
        wireSegs(body, (name, v) => { if (name === 'status') updStatus(v); });
        $('#pCancel', body).addEventListener('click', () => { added.forEach(dropMedia); dlg.close(); });
        $('#pLook', body).addEventListener('click', async () => {
          const addr = $('#pAddr', body).value.trim(), town = $('#pTown', body).value.trim();
          const box = $('#pMatches', body);
          if (!addr || !town) { msg.textContent = 'Enter a street address and a town first.'; return; }
          msg.textContent = 'Searching Connecticut sales records…';
          box.innerHTML = '';
          try {
            const rows = await ctLookup(addr, town);
            msg.textContent = '';
            if (!rows.length) { box.innerHTML = '<div class="match"><b style="font-size:13px">No recorded sale found.</b><span style="font-size:12px" class="muted">Normal for recent sales and active listings. Fill in the details below.</span></div>'; return; }
            box.innerHTML = `<div class="match"><b style="font-size:12px;color:var(--green)">Found in CT OPM real estate sales records. Pick the right sale:</b>${rows.map((r, i) => `<button type="button" data-row="${i}"><b>${e(titleCase(r.address))}, ${e(r.town)}</b><br><span class="muted">${e(PL.money(Math.round(+r.saleamount)))} · ${e((r.daterecorded || '').slice(0, 10))} · ${e(r.residentialtype || r.propertytype || '')}</span></button>`).join('')}</div>`;
            $$('[data-row]', box).forEach((b) => b.addEventListener('click', () => {
              const r = rows[+b.dataset.row];
              $('#pAddr', body).value = titleCase(r.address);
              $('#pTown', body).value = r.town;
              $('#pPrice', body).value = Math.round(+r.saleamount);
              $('#pDate', body).value = (r.daterecorded || '').slice(0, 10);
              found.verified = true;
              found.addrKey = (titleCase(r.address) + '|' + r.town).toLowerCase();
              const c = r.geo_coordinates && r.geo_coordinates.coordinates;
              if (c && c.length === 2) { found.lng = +c[0]; found.lat = +c[1]; } else { found.lat = null; found.lng = null; }
              box.innerHTML = `<div class="match"><b style="font-size:13px;color:var(--green)">Matched: ${e(PL.money(Math.round(+r.saleamount)))} on ${e((r.daterecorded || '').slice(0, 10))}</b><span class="muted" style="font-size:12px">This home will show a "Verified sale · CT public record" badge.</span></div>`;
            }));
          } catch (err) { msg.textContent = "Couldn't reach the state records right now. Fill in the details below."; }
        });
        $('#pPhoto', body).addEventListener('change', async (ev) => {
          const list = Array.from(ev.target.files || []).slice(0, Math.max(0, 8 - photos.length));
          msg.textContent = list.length ? 'Preparing photos…' : 'You can add up to 8 photos.';
          for (const f of list) {
            try {
              const blob = await shrink(f, LIVE ? 1600 : 640, LIVE ? 0.82 : 0.7);
              const p = await addUpload(blob, `media/${SLUG}/homes/${homeId}-${stamp()}${Math.random().toString(36).slice(2, 5)}.jpg`);
              photos.push(p); added.push(p);
            } catch (err) { msg.textContent = "One photo couldn't be read."; }
          }
          if (msg.textContent === 'Preparing photos…') msg.textContent = '';
          ev.target.value = '';
          drawPhotos();
        });
        $('#pSave', body).addEventListener('click', async () => {
          const status = segVal('status');
          const address = $('#pAddr', body).value.trim(), town = $('#pTown', body).value.trim();
          if (!address || !town) { msg.textContent = 'Add the street address and town.'; return; }
          if (status === 'soon' && !$('#pSoonOk', body).checked) { msg.textContent = 'Confirm the Coming Soon addendum to list this home as Coming Soon.'; return; }
          const link = $('#pLink', body).value.trim();
          if (link && !PL.safeUrl(link)) { msg.textContent = 'The listing link should start with https://'; return; }
          const key = (address + '|' + town).toLowerCase();
          let lat = found.lat, lng = found.lng;
          if (lat == null || key !== found.addrKey) { msg.textContent = 'Placing it on the map…'; const g = await geocode(address, town); lat = g[0]; lng = g[1]; }
          const h = {
            id: homeId, status, address, town,
            price: Number(String($('#pPrice', body).value).replace(/[^\d.]/g, '')) || null,
            date: $('#pDate', body).value || '',
            beds: $('#pBeds', body).value.trim(), baths: $('#pBaths', body).value.trim(),
            sqft: Number(String($('#pSqft', body).value).replace(/[^\d]/g, '')) || '',
            side: status === 'sold' ? segVal('side') : '',
            verified: status === 'sold' && found.verified && key === found.addrKey,
            note: $('#pNote', body).value.trim(), link, photos, lat, lng
          };
          if (existing) {
            (existing.photos || []).filter((p) => !photos.includes(p)).forEach(dropMedia);
            S.homes[S.homes.indexOf(existing)] = h;
          } else S.homes.unshift(h);
          dlg.close();
          changed(existing ? 'Property updated' : address + ' added to your map');
        });
      }
    },

    video: {
      title: 'Video message',
      html: () => `
        ${LIVE ? '<p>Upload a short MP4 or MOV straight from your phone, or paste a YouTube or Vimeo link. The limit is 50 MB; under 25 MB (about a minute at 720p) loads best.</p>' : '<p>Paste a YouTube or Vimeo link. Uploading a video file works on live agent pages.</p>'}
        ${segHtml('vsrc', LIVE ? [['file', 'Upload a file'], ['link', 'YouTube or Vimeo link']] : [['link', 'YouTube or Vimeo link']], LIVE && (S.video.file || !S.video.url) ? 'file' : 'link')}
        <div id="vFileRow" class="field"><label class="btn file-btn" style="align-self:flex-start">Choose a video<input type="file" id="vFile" accept="video/mp4,video/quicktime,video/webm"></label></div>
        <label class="field" id="vUrlRow">Video link<input id="vUrl" type="url" placeholder="https://www.youtube.com/watch?v=..." value="${e(S.video.url)}"></label>
        <div class="vid" id="vPrev"></div>
        <p class="status-msg" id="vMsg" role="status"></p>
        ${switchHtml('captions', 'Show captions on YouTube', 'Turns on captions where the video has them', S.video.captions)}
        <div class="actions"><button class="btn" id="vClear" type="button">Remove video</button><button class="btn btn-primary" id="vSave" type="button">Save video</button></div>`,
      wire: () => {
        wireSwitches(body);
        let src = segVal('vsrc');
        let newFile = null;
        const inp = $('#vUrl', body), pv = $('#vPrev', body), msg = $('#vMsg', body);
        const upd = () => {
          $('#vFileRow', body).hidden = src !== 'file';
          $('#vUrlRow', body).hidden = src !== 'link';
          if (src === 'file') {
            const f = newFile ? URL.createObjectURL(newFile) : mediaSrc(S.video.file);
            pv.innerHTML = f ? `<video controls playsinline src="${e(f)}"></video>` : 'Your video preview shows here.';
          } else {
            const em = PL.videoEmbed(inp.value.trim());
            pv.innerHTML = em ? `<iframe src="${e(em)}" title="Video preview" allowfullscreen></iframe>` : (inp.value.trim() ? "That link isn't a YouTube or Vimeo video." : 'Your video preview shows here.');
          }
        };
        wireSegs(body, (n, v) => { if (n === 'vsrc') { src = v; upd(); } });
        inp.addEventListener('input', upd);
        const fi = $('#vFile', body);
        if (fi) fi.addEventListener('change', () => {
          const f = fi.files && fi.files[0];
          if (!f) return;
          if (f.size > VIDEO_MAX) { msg.textContent = 'That video is ' + Math.round(f.size / 1048576) + ' MB. The limit is 50 MB; under 25 MB is best. Try exporting it at 720p.'; fi.value = ''; return; }
          msg.textContent = f.size > VIDEO_WARN ? 'This video is ' + Math.round(f.size / 1048576) + ' MB. It will work, but it may load slowly on phones.' : '';
          newFile = f; upd();
        });
        upd();
        $('#vClear', body).addEventListener('click', () => { dropMedia(S.video.file); S.video.file = ''; S.video.url = ''; dlg.close(); changed('Video removed'); });
        $('#vSave', body).addEventListener('click', async () => {
          if (src === 'link') {
            if (inp.value.trim() && !PL.videoEmbed(inp.value.trim())) { msg.textContent = 'Use a YouTube or Vimeo link.'; return; }
            dropMedia(S.video.file);
            S.video = { file: '', url: inp.value.trim(), captions: swVal('captions') };
          } else {
            if (newFile) {
              const ext = (newFile.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
              dropMedia(S.video.file);
              S.video.file = await addUpload(newFile, `media/${SLUG}/video-${stamp()}.${ext === 'mov' ? 'mov' : ext}`);
            }
            S.video.url = ''; S.video.captions = swVal('captions');
          }
          dlg.close(); changed('Video saved');
        });
      }
    },

    reviews: {
      title: 'Reviews',
      html: () => {
        const g = S.reviews.google, z = S.reviews.zillow;
        const modes = [['off', 'Off'], ['places', 'Live from Google'], ['manual', 'Enter manually']];
        if (!LIVE) modes.push(['sample', 'Sample']);
        return `
        <div class="card" style="padding:14px;display:flex;flex-direction:column;gap:12px">
          <b style="font-size:15px">Google</b>
          ${segHtml('gmode', modes, g.mode)}
          <div id="gPlaces" class="field" style="gap:10px">
            ${CFG.googleMapsKey || !LIVE ? '' : '<p style="color:var(--amber-dark)">Live Google reviews need a Google Maps API key. The site admin adds it under Settings.</p>'}
            <p>Search for the agent's Google Business Profile (or their team's). The page then loads the live rating and up to 5 recent reviews from Google every time it's opened.</p>
            <div class="lookup"><label class="field">Business name and town<input id="gq" placeholder="e.g. Jordan Ellis Realtor Guilford CT" value="${e(g.placeName)}"></label><button class="btn btn-dark" id="gSearch" type="button">Search</button></div>
            <div id="gPicked">${g.placeId ? `<div class="picked">Linked: <b>${e(g.placeName || g.placeId)}</b></div>` : ''}</div>
            <div class="place-results" id="gResults"></div>
          </div>
          <div id="gManual" class="grid3">
            <label class="field">Rating<input id="gRating" inputmode="decimal" placeholder="4.9" value="${e(g.rating)}"></label>
            <label class="field">Number of reviews<input id="gCount" inputmode="numeric" placeholder="64" value="${e(g.count)}"></label>
            <label class="field">Reviews link<input id="gUrl" type="url" placeholder="https://g.page/..." value="${e(g.url)}"></label>
          </div>
          <div class="field" id="gShowRow">How many reviews to show${segHtml('show', [['3', '3'], ['5', '5']], String(g.show) === 'all' ? '5' : g.show)}</div>
          <p class="status-msg" id="gMsg" role="status"></p>
        </div>
        <div class="card" style="padding:14px;display:flex;flex-direction:column;gap:12px">
          <b style="font-size:15px">Zillow</b>
          <p>Zillow's reviews API needs approval from Zillow, so for now enter the rating and link to the profile.</p>
          <div class="grid3">
            <label class="field">Rating<input id="zRating" inputmode="decimal" placeholder="5.0" value="${e(z.rating)}"></label>
            <label class="field">Number of reviews<input id="zCount" inputmode="numeric" value="${e(z.count)}"></label>
            <label class="field">Zillow reviews link<input id="zUrl" type="url" placeholder="https://www.zillow.com/profile/..." value="${e(z.url)}"></label>
          </div>
        </div>
        <div class="actions"><button class="btn btn-primary" id="rSave" type="button">Save</button></div>`;
      },
      wire: () => {
        let mode = S.reviews.google.mode;
        let picked = { placeId: S.reviews.google.placeId, placeName: S.reviews.google.placeName };
        const msg = $('#gMsg', body);
        const upd = () => {
          $('#gPlaces', body).hidden = mode !== 'places';
          $('#gManual', body).hidden = mode !== 'manual';
          $('#gShowRow', body).hidden = !(mode === 'places' || mode === 'sample');
        };
        wireSegs(body, (n, v) => { if (n === 'gmode') { mode = v; upd(); } });
        upd();
        $('#gSearch', body).addEventListener('click', async () => {
          const q = $('#gq', body).value.trim();
          if (!q) return;
          if (!CFG.googleMapsKey) { msg.textContent = LIVE ? 'The site admin needs to add a Google Maps API key first.' : 'Live Google search works on live agent pages once a Google Maps key is added.'; return; }
          msg.textContent = 'Searching Google…';
          try {
            await loadMaps(CFG.googleMapsKey);
            const { Place } = await google.maps.importLibrary('places');
            const { places } = await Place.searchByText({ textQuery: q, fields: ['id', 'displayName', 'formattedAddress', 'rating', 'userRatingCount', 'googleMapsURI'], maxResultCount: 6 });
            msg.textContent = places.length ? '' : 'No matches. Try the business name exactly as it shows on Google.';
            $('#gResults', body).innerHTML = places.map((p, i) => `<button type="button" data-pi="${i}"><b>${e(p.displayName)}</b><br><span class="muted">${e(p.formattedAddress || '')}${p.rating ? ' · ' + e(p.rating) + '★ (' + e(p.userRatingCount || 0) + ')' : ' · no reviews yet'}</span></button>`).join('');
            $$('[data-pi]', body).forEach((b) => b.addEventListener('click', () => {
              const p = places[+b.dataset.pi];
              picked = { placeId: p.id, placeName: p.displayName, url: p.googleMapsURI || '' };
              $('#gPicked', body).innerHTML = `<div class="picked">Linked: <b>${e(p.displayName)}</b>${p.rating ? ' · ' + e(p.rating) + '★ (' + e(p.userRatingCount || 0) + ' reviews)' : ''}</div>`;
              $('#gResults', body).innerHTML = '';
            }));
          } catch (err) { msg.textContent = "Google search didn't work. Check that the API key allows the Maps JavaScript API and Places API (New), and allows this website."; }
        });
        $('#rSave', body).addEventListener('click', () => {
          const g = S.reviews.google;
          if (mode === 'places' && !picked.placeId) { msg.textContent = 'Search for and pick a Google listing first.'; return; }
          g.mode = mode;
          if (mode === 'places') { g.placeId = picked.placeId; g.placeName = picked.placeName; if (picked.url) g.url = picked.url; }
          if (mode === 'manual') { g.rating = $('#gRating', body).value.trim(); g.count = $('#gCount', body).value.trim(); g.url = $('#gUrl', body).value.trim(); }
          g.show = segVal('show') || '3';
          const z = S.reviews.zillow;
          z.rating = $('#zRating', body).value.trim(); z.count = $('#zCount', body).value.trim(); z.url = $('#zUrl', body).value.trim();
          if ((g.url && !PL.safeUrl(g.url)) || (z.url && !PL.safeUrl(z.url))) { msg.textContent = 'Links should start with https://'; return; }
          dlg.close(); changed('Reviews updated');
        });
      }
    },

    portals: {
      title: 'Zillow, Homes.com & Realtor.com',
      html: () => `
        <p>Paste the agent profile links. They show as buttons under "Find me on." Leave one blank to hide it.</p>
        <label class="field">Zillow profile<input id="z" type="url" value="${e(S.portals.zillow)}" placeholder="https://www.zillow.com/profile/..."></label>
        <label class="field">Homes.com profile<input id="hm" type="url" value="${e(S.portals.homes)}" placeholder="https://www.homes.com/real-estate-agents/..."></label>
        <label class="field">Realtor.com profile<input id="rl" type="url" value="${e(S.portals.realtor)}" placeholder="https://www.realtor.com/realestateagents/..."></label>
        <p class="status-msg" id="poMsg" role="status"></p>
        <div class="actions"><button class="btn btn-primary" id="poSave" type="button">Save links</button></div>`,
      wire: () => {
        $('#poSave', body).addEventListener('click', () => {
          const v = { zillow: $('#z', body).value.trim(), homes: $('#hm', body).value.trim(), realtor: $('#rl', body).value.trim() };
          if (Object.values(v).some((u) => u && !PL.safeUrl(u))) { $('#poMsg', body).textContent = 'Links should start with https://'; return; }
          S.portals = v; dlg.close(); changed('Profile links saved');
        });
      }
    },

    map: {
      title: 'Property map',
      html: () => `
        <p>${S.homes.length} homes · ${S.homes.filter((h) => h.status === 'sold').length} sold, ${S.homes.filter((h) => h.status === 'active').length} active, ${S.homes.filter((h) => h.status === 'soon').length} coming soon.</p>
        ${switchHtml('showSold', 'Show sold prices', 'Uses the recorded sale price', S.map.showSold)}
        ${switchHtml('showSearch', 'Show search bar', 'Visitors search by town or street', S.map.showSearch)}
        ${switchHtml('showMap', 'Show map', 'Turn off for a simple list', S.map.showMap)}
        <div class="actions"><button class="btn" id="mAdd" type="button">+ Add a property</button><button class="btn btn-primary" id="mSave" type="button">Save</button></div>`,
      wire: () => {
        wireSwitches(body);
        $('#mAdd', body).addEventListener('click', () => open('property'));
        $('#mSave', body).addEventListener('click', () => { S.map = { showSold: swVal('showSold'), showSearch: swVal('showSearch'), showMap: swVal('showMap') }; dlg.close(); changed('Map settings saved'); });
      }
    },

    profile: {
      title: 'Profile & contact',
      html: () => {
        const a = S.agent;
        const f = (id, label, val, type = 'text', ph = '') => `<label class="field">${label}<input id="a_${id}" type="${type}" value="${e(val)}" placeholder="${e(ph)}"></label>`;
        const ph = mediaSrc(a.photo);
        return `<div class="headshot"><div class="av-lg" id="hsPrev">${ph ? `<img src="${e(ph)}" alt="">` : e(PL.initials(a.name))}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap"><label class="btn btn-sm file-btn">Upload profile photo<input type="file" id="hsFile" accept="image/*"></label><button class="btn btn-sm" id="hsRm" type="button">Remove</button></div></div>
          <div class="grid2">${f('name', 'Name', a.name)}${f('title', 'Title', a.title)}${f('brokerage', 'Brokerage', a.brokerage)}${f('area', 'Area served', a.area, 'text', 'e.g. Shoreline CT')}${f('phone', 'Mobile phone', a.phone, 'tel')}${f('email', 'Email', a.email, 'email')}${f('license', 'CT license #', a.license, 'text', 'RES.0000000')}${f('homesSold', 'Homes sold', a.homesSold, 'text', 'optional')}${f('years', 'Years in real estate', a.years, 'text', 'optional')}${f('brokerPhone', 'Brokerage phone', a.brokerPhone, 'tel')}</div>
          ${f('brokerAddress', 'Brokerage address', a.brokerAddress)}
          <p>Connecticut's advertising rules call for the brokerage name and contact details on agent advertising. They show in the page footer.</p>
          <label class="field">About me<textarea id="a_bio" maxlength="800">${e(a.bio)}</textarea></label>
          <p class="status-msg" id="aMsg" role="status"></p>
          <div class="actions"><button class="btn btn-primary" id="aSave" type="button">Save</button></div>`;
      },
      wire: () => {
        let photo = S.agent.photo;
        let newPhoto = null;
        $('#hsFile', body).addEventListener('change', async (ev) => {
          const f = ev.target.files && ev.target.files[0];
          if (!f) return;
          try {
            const blob = await shrink(f, 600, 0.85);
            if (newPhoto) dropMedia(newPhoto);
            newPhoto = await addUpload(blob, `media/${SLUG}/headshot-${stamp()}.jpg`);
            photo = newPhoto;
            $('#hsPrev', body).innerHTML = `<img src="${e(mediaSrc(photo))}" alt="">`;
          } catch (err) { $('#aMsg', body).textContent = "That photo couldn't be read."; }
        });
        $('#hsRm', body).addEventListener('click', () => { if (newPhoto) { dropMedia(newPhoto); newPhoto = null; } photo = ''; $('#hsPrev', body).textContent = PL.initials($('#a_name', body).value); });
        $('#aSave', body).addEventListener('click', () => {
          const email = $('#a_email', body).value.trim();
          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $('#aMsg', body).textContent = 'Check the email address.'; return; }
          ['name', 'title', 'brokerage', 'area', 'phone', 'email', 'license', 'homesSold', 'years', 'brokerPhone', 'brokerAddress', 'bio'].forEach((k) => { S.agent[k] = $('#a_' + k, body).value.trim(); });
          if (photo !== S.agent.photo) { dropMedia(S.agent.photo); S.agent.photo = photo; }
          dlg.close(); changed('Profile saved');
        });
        dlg.addEventListener('close', function once() { dlg.removeEventListener('close', once); if (newPhoto && S.agent.photo !== newPhoto) dropMedia(newPhoto); });
      }
    },

    leads: {
      title: 'Open house sign-in',
      html: () => {
        const l = LIVE ? LEADS.map((x) => ({ ...x, at: x.created_at })) : (S.leads || []);
        if (LIVE) return l.length ? l.map((x) => `<div class="card block"><span class="grow"><b>${e(x.name)}</b><small>${e(x.contact)}${x.home ? ' · ' + e(x.home) : ''} · ${e(new Date(x.at).toLocaleString())}</small></span></div>`).join('') : '<p>No sign-ins yet. Visitors who use the open house form on your page show up here.</p>';
        return l.length ? l.map((x) => `<div class="card block"><span class="grow"><b>${e(x.name)}</b><small>${e(x.contact)}${x.home ? ' · ' + e(x.home) : ''} · ${e(new Date(x.at).toLocaleString())}</small></span></div>`).join('') + '<div class="actions"><button class="btn" id="lClear" type="button">Clear sign-ins</button></div>' : '<p>No sign-ins yet. Open the client page and try the open house form.</p>';
      },
      wire: () => { const c = $('#lClear', body); if (c) c.addEventListener('click', () => { S.leads = []; dlg.close(); changed('Sign-ins cleared'); }); }
    }
  };

  function open(key, arg) {
    const p = panels[key];
    if (!p) return;
    $('#dlgTitle').textContent = typeof p.title === 'function' ? p.title(arg) : p.title;
    body.innerHTML = p.html(arg);
    p.wire(arg);
    if (!dlg.open) dlg.showModal();
    body.scrollTop = 0;
  }

  /* ---------------- services ---------------- */
  function titleCase(s) { return String(s || '').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()); }

  async function ctLookup(addr, town) {
    const clean = (s) => s.toUpperCase().replace(/['%_\\]/g, '').replace(/\s+/g, ' ').trim();
    const parts = clean(addr).split(' ');
    const num = /^\d+[A-Z]?$/.test(parts[0]) ? parts[0] : '';
    const street = parts.slice(num ? 1 : 0).find((w) => w.length > 2) || parts[1] || '';
    if (!street) return [];
    const like = num ? `${num} ${street}%` : `%${street}%`;
    const where = `upper(address) like '${like}' AND upper(town)='${clean(town)}'`;
    const url = 'https://data.ct.gov/resource/5mzw-sjtu.json?' + new URLSearchParams({ $where: where, $order: 'daterecorded DESC', $limit: '5' });
    const res = await fetch(url);
    if (!res.ok) throw new Error('lookup failed');
    return (await res.json()).filter((r) => +r.saleamount > 0);
  }

  async function geocode(address, town) {
    try {
      const url = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ format: 'json', limit: '1', countrycodes: 'us', q: `${address}, ${town}, Connecticut` });
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (res.ok) { const j = await res.json(); if (j[0]) return [+j[0].lat, +j[0].lon]; }
    } catch (err) { /* fall through */ }
    const c = PL.townCenters[town.toLowerCase()] || [41.6, -72.7];
    return [c[0] + (Math.random() - 0.5) * 0.02, c[1] + (Math.random() - 0.5) * 0.03];
  }

  function loadMaps(key) {
    if (window.google && window.google.maps && window.google.maps.importLibrary) return Promise.resolve();
    if (window.__plMapsLoading) return window.__plMapsLoading;
    window.__plMapsLoading = new Promise((resolve, reject) => {
      window.__plMapsReady = resolve;
      const s = document.createElement('script');
      s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) + '&v=weekly&loading=async&libraries=places&callback=__plMapsReady';
      s.async = true; s.onerror = () => { window.__plMapsLoading = null; reject(new Error('maps failed')); };
      document.head.appendChild(s);
    });
    return window.__plMapsLoading;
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
  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });
  }

  boot();
})();
