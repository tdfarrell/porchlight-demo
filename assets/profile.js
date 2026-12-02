/* Porchlight client page.
   Modes: live (window.PL_SLUG set by an agent's page) · preview (?preview=1, fed by the editor) · demo (localStorage). */
(function () {
  if (window.self !== window.top) document.documentElement.classList.add('in-frame');
  const params = new URLSearchParams(location.search);
  const MODE = window.PL_SLUG ? 'live' : params.get('preview') ? 'preview' : 'demo';
  const LIVE = MODE !== 'demo';

  const ICON = {
    house: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#F2B544" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><circle cx="12" cy="14" r="2.2" fill="#F2B544"/></svg>',
    phone: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>',
    text: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    mail: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
    out: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#14213D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7"/><path d="M8 7h9v9"/></svg>',
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5B6170" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
    home: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="rgba(20,33,61,.4)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>',
    play: '<svg width="22" height="22" viewBox="0 0 24 24" fill="#14213D" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>'
  };
  const e = PL.esc;
  let S = null;
  let CFG = { googleMapsKey: '', adminEmail: '' };
  const ui = { filter: 'all', q: '', sel: null, photo: 0 };
  let map = null, markerLayer = null;
  const mq = window.matchMedia('(min-width: 1024px)');
  let isDesk = mq.matches;
  const MAIN = ['video', 'homes', 'about'];
  let google = { key: '', data: null, state: 'idle' };
  let BACKEND = false; // true when this live page came from Supabase (sign-ins are saved there)

  function stars(n) { const r = Math.max(0, Math.min(5, Math.round(Number(n) || 0))); return '★★★★★'.slice(0, r) + '☆☆☆☆☆'.slice(0, 5 - r); }
  function tel(p) { return String(p || '').replace(/[^\d+]/g, ''); }
  function first(name) { return String(name || '').split(' ')[0]; }

  function contactButtons() {
    const a = S.agent;
    return `<button class="save" id="saveBtn">Save contact</button>
      <div class="contact-row">
        ${a.phone ? `<a href="tel:${e(tel(a.phone))}">${ICON.phone}Call</a><a href="sms:${e(tel(a.phone))}">${ICON.text}Text</a>` : ''}
        ${a.email ? `<a href="mailto:${e(a.email)}">${ICON.mail}Email</a>` : ''}
      </div>`;
  }

  /* ---------- Google reviews ---------- */
  function googleBlock() {
    const g = S.reviews.google;
    if (g.mode === 'sample') {
      const n = g.show === 'all' ? S.reviews.samples.length : Number(g.show || 3);
      return { rating: g.rating, count: g.count, url: '', items: S.reviews.samples.slice(0, n).map((r) => ({ ...r, source: 'Google' })), badge: 'Sample reviews' };
    }
    if (g.mode === 'places' && g.placeId && CFG.googleMapsKey) {
      if (google.state === 'ok' && google.data) {
        const n = g.show === 'all' ? 5 : Number(g.show || 3);
        return { ...google.data, items: google.data.items.slice(0, n), badge: 'Live from Google' };
      }
      if (google.state !== 'error') { loadGoogle(); return { loading: true }; }
    }
    if ((g.mode === 'manual' || g.mode === 'places') && (g.rating || g.url)) {
      return { rating: g.rating, count: g.count, url: g.url, items: [], badge: '' };
    }
    return null;
  }

  function loadMapsScript(key) {
    if (window.google && window.google.maps && window.google.maps.importLibrary) return Promise.resolve();
    if (window.__plMapsLoading) return window.__plMapsLoading;
    window.__plMapsLoading = new Promise((resolve, reject) => {
      window.__plMapsReady = resolve;
      const s = document.createElement('script');
      s.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) + '&v=weekly&loading=async&libraries=places&callback=__plMapsReady';
      s.async = true; s.onerror = () => reject(new Error('maps failed'));
      document.head.appendChild(s);
    });
    return window.__plMapsLoading;
  }

  async function loadGoogle() {
    const g = S.reviews.google;
    const key = g.placeId + '|' + CFG.googleMapsKey;
    if (google.key === key && google.state !== 'idle') return;
    google = { key, data: null, state: 'loading' };
    try {
      await loadMapsScript(CFG.googleMapsKey);
      const { Place } = await window.google.maps.importLibrary('places');
      const p = new Place({ id: g.placeId });
      await p.fetchFields({ fields: ['displayName', 'rating', 'userRatingCount', 'reviews', 'googleMapsURI'] });
      google.data = {
        rating: p.rating, count: p.userRatingCount, url: p.googleMapsURI || g.url,
        items: (p.reviews || []).map((r) => ({
          who: (r.authorAttribution && r.authorAttribution.displayName) || 'Google user',
          whoUrl: r.authorAttribution && r.authorAttribution.uri,
          when: r.relativePublishTimeDescription || '',
          stars: r.rating, text: typeof r.text === 'string' ? r.text : (r.text && r.text.text) || '', source: 'Google'
        })).filter((r) => r.text)
      };
      google.state = 'ok';
    } catch (err) {
      google.state = 'error';
    }
    if (google.key === key) render();
  }

  const sections = {
    contact() { return `<section class="sec">${contactButtons()}</section>`; },
    video() {
      const v = S.video;
      const file = PL.media(v.file);
      const src = PL.videoEmbed(v.url);
      let inner = '';
      if (file) inner = `<video controls playsinline preload="metadata" src="${e(file)}"></video>`;
      else if (src) inner = `<iframe src="${e(src)}${v.captions ? (src.includes('?') ? '&' : '?') + 'cc_load_policy=1' : ''}" title="Video message from ${e(S.agent.name)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
      else if (!LIVE) inner = `<div class="video-empty"><span class="play">${ICON.play}</span><span style="font-size:14px;font-weight:600">A 60-second hello from ${e(first(S.agent.name))}</span><span style="font-size:12px;color:var(--soft)">Add a video in the editor to show it here.</span></div>`;
      else return '';
      return `<section class="sec"><h2>A quick hello</h2><div class="video">${inner}</div></section>`;
    },
    reviews() {
      const g = googleBlock();
      const z = S.reviews.zillow;
      const zOk = z.rating || PL.safeUrl(z.url);
      if (!g && !zOk) return '';
      if (g && g.loading) return `<section class="sec"><div class="card reviews"><h2>Reviews</h2><p class="muted" style="margin:0;font-size:14px">Loading Google reviews…</p></div></section>`;
      const zLine = z.rating ? `${e(z.rating)}★ on Zillow${z.count ? ` (${e(z.count)})` : ''}` : '';
      const head = g && g.rating
        ? `<div class="rating"><b>${e(Number(g.rating).toFixed(1))}</b><div><div class="stars" style="font-size:18px">${stars(g.rating)}</div><span class="muted" style="font-size:12px">${g.count ? e(g.count) + ' Google reviews' : 'Google rating'}${zLine ? ' · ' + zLine : ''}</span></div></div>`
        : z.rating ? `<div class="rating"><b>${e(Number(z.rating).toFixed(1))}</b><div><div class="stars" style="font-size:18px">${stars(z.rating)}</div><span class="muted" style="font-size:12px">${z.count ? e(z.count) + ' Zillow reviews' : 'Zillow rating'}</span></div></div>` : '';
      const items = g ? g.items : [];
      const gUrl = g && PL.safeUrl(g.url);
      const zUrl = PL.safeUrl(z.url);
      return `<section class="sec"><div class="card reviews">
        <div class="sec-head"><h2>Reviews</h2>${g && g.badge ? `<span class="pill" style="color:var(--green);background:var(--green-bg)">${e(g.badge)}</span>` : ''}</div>
        ${head}
        ${items.map((r) => `<div class="review"><div class="sec-head"><b style="font-size:13px">${PL.safeUrl(r.whoUrl) ? `<a href="${e(PL.safeUrl(r.whoUrl))}" target="_blank" rel="noopener" style="color:inherit">${e(r.who)}</a>` : e(r.who)}</b><span class="stars" style="font-size:12px">${stars(r.stars)}</span></div><p>${e(r.text)}</p><span class="muted" style="font-size:12px">${e(r.source)}${r.when ? ' · ' + e(r.when) : ''}</span></div>`).join('')}
        ${g && g.badge === 'Live from Google' ? '<span class="muted" style="font-size:11px">Reviews provided by Google</span>' : ''}
        ${gUrl || zUrl ? `<div class="two">${gUrl ? `<a class="btn" href="${e(gUrl)}" target="_blank" rel="noopener">Google reviews</a>` : ''}${zUrl ? `<a class="btn" href="${e(zUrl)}" target="_blank" rel="noopener">Zillow reviews</a>` : ''}</div>` : ''}
      </div></section>`;
    },
    portals() {
      const p = S.portals;
      const list = [['Zillow', p.zillow], ['Homes.com', p.homes], ['Realtor.com', p.realtor]].filter(([, u]) => PL.safeUrl(u));
      if (!list.length) return '';
      return `<section class="sec"><h2>Find me on</h2>${list.map(([n, u]) => `<a class="portal" href="${e(PL.safeUrl(u))}" target="_blank" rel="noopener"><div><b>${e(n)}</b><span>Agent profile</span></div>${ICON.out}</a>`).join('')}</section>`;
    },
    homes() {
      if (!S.homes.length) return LIVE ? '' : '<section class="sec"><h2>My homes</h2><p class="muted">No homes yet.</p></section>';
      const m = S.map;
      return `<section class="sec" id="homesSec">
        <div class="sec-head"><h2>My homes</h2><span class="muted" style="font-size:12px" id="homeCount"></span></div>
        ${m.showSearch ? `<label class="search">${ICON.search}<span class="sr-only">Search homes by town or street</span><input id="q" type="search" placeholder="Search town or street" autocomplete="off"></label>` : ''}
        <div class="chips" role="group" aria-label="Filter homes">
          ${[['all', 'All'], ['sold', 'Sold'], ['active', 'Active'], ['soon', 'Coming Soon']].map(([id, l]) => `<button class="chip" data-f="${id}" aria-pressed="${ui.filter === id}">${l}</button>`).join('')}
        </div>
        <div class="homes-body${m.showMap ? '' : ' no-map'}">
          ${m.showMap ? '<div id="map" role="region" aria-label="Map of homes"></div>' : ''}
          <div class="homes-side"><div id="selCard"></div><div id="homeList" class="home-list"></div></div>
        </div>
      </section>`;
    },
    about() {
      if (!S.agent.bio) return '';
      return `<section class="sec about"><h2>About me</h2><div class="card" style="padding:16px"><p style="white-space:pre-line">${e(S.agent.bio)}</p></div></section>`;
    },
    openhouse() {
      if (MODE === 'live' && !BACKEND && !S.agent.email) return '';
      return `<section class="sec"><div class="oh">
        <h3 style="font-size:17px;font-weight:600">At one of my open houses?</h3>
        <p>${LIVE ? `Leave your name and contact info and ${e(first(S.agent.name))} will follow up.` : 'Sign in to get the disclosure packet and new listings like this one.'}</p>
        <form id="ohForm"><label class="sr-only" for="ohName">Name</label><input id="ohName" required placeholder="Your name" autocomplete="name"><label class="sr-only" for="ohContact">Email or phone</label><input id="ohContact" required placeholder="Email or phone"><label class="sr-only" for="ohAddr">Which open house?</label><input id="ohAddr" placeholder="Which home? (optional)"><button class="btn btn-primary" type="submit">Sign in</button></form>
      </div></section>`;
    }
  };

  function render() {
    if (!S) return;
    isDesk = mq.matches;
    document.body.classList.toggle('desk', isDesk);
    const a = S.agent;
    document.title = (a.name || 'Agent') + (a.brokerage ? ' · ' + a.brokerage : '');
    if (MODE === 'live' && S.status === 'disabled') {
      document.getElementById('app').innerHTML = `<div class="sec" style="padding:80px 24px;text-align:center"><h1 style="font-size:26px">This page isn't available</h1><p class="muted">It may have been turned off by the site admin.</p></div>`;
      return;
    }
    const on = S.sections.filter((x) => x.on && sections[x.id]);
    const contactOn = on.some((x) => x.id === 'contact');
    const photo = PL.media(a.photo);
    const g = S.reviews.google;
    const liveG = google.state === 'ok' && google.data;
    const gr = liveG ? google.data.rating : g.rating, gc = liveG ? google.data.count : g.count;
    const stats = [
      a.homesSold !== '' && a.homesSold != null ? `<div class="stat"><b>${e(a.homesSold)}</b><span>homes sold</span></div>` : '',
      gr && g.mode !== 'off' ? `<div class="stat"><b>${e(Number(gr).toFixed(1))}<span style="color:var(--amber)">★</span></b><span>${gc ? e(gc) + ' reviews' : 'Google rating'}</span></div>` : '',
      a.years !== '' && a.years != null ? `<div class="stat"><b>${e(a.years)} yrs</b><span>in real estate</span></div>` : ''
    ].filter(Boolean);
    const hero = `
      <header class="hero"><div class="hero-in">
        <div class="hero-top"><span class="brand">${ICON.house}Porchlight</span>${LIVE ? '' : '<span class="pill" style="background:rgba(255,255,255,.12)">Demo · sample data</span>'}</div>
        <div class="hero-id"><div class="avatar"${photo ? ' style="background:#fff"' : ''} aria-hidden="true">${photo ? `<img src="${e(photo)}" alt="">` : e(PL.initials(a.name))}</div>
          <div><h1>${e(a.name)}</h1>${a.title ? `<span class="sub">${e(a.title)}</span>` : ''}<span class="sub">${e([a.brokerage, a.area].filter(Boolean).join(' · '))}</span></div></div>
        ${stats.length ? `<div class="stats" style="grid-template-columns:repeat(${stats.length},minmax(0,1fr))">${stats.join('')}</div>` : ''}
        ${isDesk && contactOn ? `<div class="hero-actions">${contactButtons()}</div>` : ''}
      </div></header>`;
    const footBits = LIVE
      ? [a.brokerage && `<b>${e(a.brokerage)}</b>`, (a.brokerAddress || a.brokerPhone) && `<span>${e([a.brokerAddress, a.brokerPhone].filter(Boolean).join(' · '))}</span>`, `<span>${e(a.name)}${a.license ? ', CT License ' + e(a.license) : ''}</span>`, S.homes.some((h) => h.verified) && '<span>Sales marked "Verified" match State of Connecticut OPM real estate sales records.</span>']
      : [`<b>${e(a.brokerage)}</b>`, '<span>[BROKERAGE ADDRESS] · [BROKER PHONE]</span>', `<span>${e(a.name)}, CT License ${e(a.license)}</span>`, '<span>Sold homes matched to CT OPM real estate sales records where available.</span>'];
    const foot = `<footer class="foot">${footBits.filter(Boolean).join('')}<span style="margin-top:6px">Made with Porchlight</span></footer>`;
    let bodyHtml;
    if (isDesk) {
      const main = on.filter((x) => MAIN.includes(x.id)).map((x) => sections[x.id]()).join('');
      const side = on.filter((x) => !MAIN.includes(x.id) && x.id !== 'contact').map((x) => sections[x.id]()).join('');
      bodyHtml = `<div class="desk-cols"><div class="desk-main">${main}</div><aside class="desk-side">${side}</aside></div>`;
    } else {
      bodyHtml = on.map((x) => sections[x.id]()).join('');
    }
    document.getElementById('app').innerHTML = hero + bodyHtml + foot;
    if (map) { try { map.stop(); map.off(); map.remove(); } catch (err) { /* ignore */ } map = null; }
    wire();
  }

  function filtered() {
    const q = ui.q.trim().toLowerCase();
    return S.homes.filter((h) => (ui.filter === 'all' || h.status === ui.filter) && (!q || (h.address + ' ' + h.town).toLowerCase().includes(q)));
  }

  function renderHomes() {
    const cnt = document.getElementById('homeCount');
    if (!cnt) return;
    const list = filtered();
    cnt.textContent = list.length + (list.length === 1 ? ' home' : ' homes');
    document.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.f === ui.filter)));
    const sel = list.find((h) => h.id === ui.sel) || list[0];
    if (!sel || sel.id !== ui.sel) ui.photo = 0;
    ui.sel = sel ? sel.id : null;
    const price = (h) => (h.status === 'sold' && !S.map.showSold) ? 'Sold' : PL.money(h.price);
    const photos = sel ? (sel.photos || []).map(PL.media).filter(Boolean) : [];
    const pi = photos.length ? ui.photo % photos.length : 0;
    document.getElementById('selCard').innerHTML = sel ? `<div class="sel-card">
      ${photos.length ? `<button class="thumb" id="thumbBtn" aria-label="Next photo" style="border:none;padding:0;position:relative"><img src="${e(photos[pi])}" alt="Photo of ${e(sel.address)}">${photos.length > 1 ? `<span class="photo-count">${pi + 1}/${photos.length}</span>` : ''}</button>` : `<div class="thumb">${ICON.home}</div>`}
      <div class="meta">
        <span class="st" style="color:${sel.status === 'soon' ? 'var(--amber-dark)' : PL.statusColor[sel.status]}">${PL.statusLabel[sel.status] || ''}${sel.date ? ' · ' + e(new Date(sel.date + 'T12:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' })) : ''}</span>
        <span class="price">${e(price(sel))}</span>
        <b style="font-size:13px">${e(sel.address)}, ${e(sel.town)}</b>
        <span class="muted" style="font-size:12px">${[sel.beds && sel.beds + ' bd', sel.baths && sel.baths + ' ba', sel.sqft && Number(sel.sqft).toLocaleString() + ' sq ft'].filter(Boolean).join(' · ')}</span>
        ${sel.verified ? `<span class="verified">Verified sale · CT public record${sel.side ? ' · ' + e(sel.side) : ''}</span>` : sel.side ? `<span class="muted" style="font-size:12px">${e(sel.side)}</span>` : ''}
        ${sel.note ? `<span style="font-size:12px;font-weight:600;color:var(--amber-dark)">${e(sel.note)}</span>` : ''}
        ${PL.safeUrl(sel.link) ? `<a href="${e(PL.safeUrl(sel.link))}" target="_blank" rel="noopener" style="font-size:12px;font-weight:600">View listing</a>` : ''}
      </div></div>` : '<p class="muted" style="margin:0;font-size:14px">No homes match that search.</p>';
    const tb = document.getElementById('thumbBtn');
    if (tb) tb.addEventListener('click', () => { ui.photo = pi + 1; renderHomes(); });
    document.getElementById('homeList').innerHTML = list.map((h) => `<button class="row" data-id="${e(h.id)}"><span class="dot" style="background:${PL.statusColor[h.status]}"></span><span class="grow"><b>${e(h.address)}, ${e(h.town)}</b><small>${PL.statusLabel[h.status] || ''}${h.beds ? ' · ' + e(h.beds) + ' bd' : ''}${h.baths ? ' · ' + e(h.baths) + ' ba' : ''}</small></span><span class="pr">${e(h.status === 'sold' && !S.map.showSold ? '' : PL.short(h.price))}</span></button>`).join('');
    document.querySelectorAll('.row').forEach((r) => r.addEventListener('click', () => { ui.sel = r.dataset.id; ui.photo = 0; renderHomes(); }));
    drawMarkers(list, sel);
  }

  function drawMarkers(list, sel) {
    const el = document.getElementById('map');
    if (!el || typeof L === 'undefined') return;
    let fit = false;
    if (!map) {
      map = L.map(el, { scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false }).setView([41.29, -72.69], 11);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
      markerLayer = L.layerGroup().addTo(map);
      fit = true;
    }
    markerLayer.clearLayers();
    const pts = [];
    list.forEach((h) => {
      if (typeof h.lat !== 'number' || typeof h.lng !== 'number') return;
      const label = h.status === 'soon' ? 'Soon' : (h.status === 'sold' && !S.map.showSold ? 'Sold' : PL.short(h.price));
      const isSel = sel && sel.id === h.id;
      const icon = L.divIcon({ className: '', html: `<span class="pin${isSel ? ' sel' : ''}" style="background:${PL.statusColor[h.status]};color:${PL.statusText[h.status]}">${e(label)}</span>`, iconSize: [0, 0] });
      const m = L.marker([h.lat, h.lng], { icon, title: h.address + ', ' + h.town, keyboard: true, zIndexOffset: isSel ? 1000 : 0 });
      m.on('click', () => { ui.sel = h.id; ui.photo = 0; renderHomes(); });
      markerLayer.addLayer(m);
      pts.push([h.lat, h.lng]);
    });
    if ((fit || ui.refit) && pts.length) { map.fitBounds(pts, { padding: [36, 36], maxZoom: 14 }); ui.refit = false; }
  }

  function vcard() {
    const a = S.agent;
    const parts = String(a.name || '').split(' ');
    const v = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + a.name, 'N:' + parts.slice(-1)[0] + ';' + parts.slice(0, -1).join(' ') + ';;;', a.brokerage && 'ORG:' + a.brokerage, a.title && 'TITLE:' + a.title, a.phone && 'TEL;TYPE=CELL:' + a.phone, a.email && 'EMAIL:' + a.email, 'URL:' + location.href.split(/[?#]/)[0], 'END:VCARD'].filter(Boolean).join('\r\n');
    const url = URL.createObjectURL(new Blob([v], { type: 'text/vcard' }));
    const link = document.createElement('a');
    link.href = url; link.download = (a.name || 'contact').replace(/\s+/g, '-') + '.vcf';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function toast(msg) {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  function wire() {
    const sb = document.getElementById('saveBtn');
    if (sb) sb.addEventListener('click', () => { vcard(); sb.textContent = 'Saved to contacts'; sb.classList.add('done'); });
    const q = document.getElementById('q');
    if (q) { q.value = ui.q; q.addEventListener('input', () => { ui.q = q.value; ui.refit = true; renderHomes(); }); }
    document.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => { ui.filter = c.dataset.f; ui.refit = true; renderHomes(); }));
    const f = document.getElementById('ohForm');
    if (f) f.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const name = document.getElementById('ohName').value.trim();
      const contact = document.getElementById('ohContact').value.trim();
      const addr = document.getElementById('ohAddr').value.trim();
      if (MODE === 'live' && BACKEND) {
        const btn = f.querySelector('button'); btn.disabled = true;
        sbFetch('leads', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ agent_slug: S.slug, name, contact, home: addr || null }) })
          .then((r) => { if (!r.ok) throw new Error(); toast("Thanks! You're signed in. " + first(S.agent.name) + ' will be in touch.'); f.reset(); })
          .catch(() => toast("Sorry, that didn't go through. Please try again."))
          .finally(() => { btn.disabled = false; });
        return;
      }
      if (LIVE) {
        const subject = 'Open house sign-in: ' + name;
        const bodyTxt = `Name: ${name}\nContact: ${contact}${addr ? '\nOpen house: ' + addr : ''}\n\nSent from your Porchlight page.`;
        location.href = 'mailto:' + encodeURIComponent(S.agent.email) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(bodyTxt);
        toast('Opening your email app to send this to ' + first(S.agent.name));
      } else {
        const s = PL.load();
        s.leads.unshift({ name, contact, home: addr, at: new Date().toISOString() });
        PL.save(s); S = s;
        toast("Thanks! You're signed in.");
      }
      f.reset();
    });
    renderHomes();
  }

  mq.addEventListener('change', () => render());

  async function boot() {
    if (MODE === 'demo') {
      S = PL.load();
      window.addEventListener('storage', (ev) => { if (ev.key === PL_KEY) { S = PL.load(); render(); } });
      window.addEventListener('message', (ev) => { if (ev.origin === location.origin && ev.data === 'pl-refresh') { S = PL.load(); render(); } });
      render();
      return;
    }
    if (MODE === 'preview') {
      window.addEventListener('message', (ev) => {
        if (ev.origin !== location.origin || !ev.data || ev.data.type !== 'pl-state') return;
        S = PL.normalize(ev.data.state);
        PL.overrides = ev.data.overrides || {};
        CFG = Object.assign(CFG, ev.data.config || {});
        render();
      });
      if (window.parent !== window) window.parent.postMessage({ type: 'pl-ready' }, location.origin);
      document.getElementById('app').innerHTML = '<p class="muted" style="padding:40px;text-align:center">Loading preview…</p>';
      return;
    }
    const slug = String(window.PL_SLUG).replace(/[^a-z0-9-]/g, '');
    const notFound = () => { document.getElementById('app').innerHTML = `<div class="sec" style="padding:80px 24px;text-align:center"><h1 style="font-size:26px">Page not available</h1><p class="muted">There's no Porchlight page at this address, or it's been turned off. Check the link and try again.</p></div>`; };
    if (!slug) { notFound(); return; }
    const C = window.PL_CONFIG || {};
    let row = null, backendOk = false;
    if (C.supabaseUrl && C.supabaseKey) {
      try {
        const [a, st] = await Promise.all([
          sbFetch('agents?slug=eq.' + encodeURIComponent(slug) + '&select=slug,name,status,profile').then((r) => { if (!r.ok) throw new Error('backend'); return r.json(); }),
          sbFetch('settings?id=eq.1&select=google_maps_key').then((r) => (r.ok ? r.json() : [])).catch(() => [])
        ]);
        row = a[0] || null;
        if (st[0]) CFG.googleMapsKey = st[0].google_maps_key || '';
        BACKEND = true; backendOk = true;
      } catch (err) { /* backend unreachable: fall back to repo data below */ }
    }
    if (row) {
      S = PL.normalize(Object.assign({}, row.profile || {}, { slug, status: row.status }));
      if (!S.agent.name) S.agent.name = row.name;
      render();
      return;
    }
    if (backendOk) { notFound(); return; } // no row: missing, or turned off by the admin
    /* Pages saved by the earlier GitHub-only prototype, used only when the backend isn't set up or can't be reached. */
    try {
      const [p, c] = await Promise.all([
        fetch('data/agents/' + slug + '/profile.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('missing'); return r.json(); }),
        fetch('data/config.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
      ]);
      CFG = Object.assign(CFG, c);
      S = PL.normalize(p);
      BACKEND = false;
      render();
    } catch (err) { notFound(); }
  }
  function sbFetch(path, opts = {}) {
    const C = window.PL_CONFIG || {};
    const headers = { apikey: C.supabaseKey, 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (/^eyJ/.test(C.supabaseKey)) headers.Authorization = 'Bearer ' + C.supabaseKey;
    return fetch(C.supabaseUrl + '/rest/v1/' + path, { ...opts, headers, cache: 'no-store' });
  }
  boot();
})();
