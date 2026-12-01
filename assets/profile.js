(function () {
  if (window.self !== window.top) document.documentElement.classList.add('in-frame');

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
  let S = PL.load();
  const ui = { filter: 'all', q: '', sel: null };
  let map = null, markerLayer = null;
  const mq = window.matchMedia('(min-width: 1024px)');
  let isDesk = mq.matches;
  const MAIN = ['video', 'homes', 'about'];

  function contactButtons() {
    const a = S.agent;
    return `<button class="save" id="saveBtn">Save contact</button>
        <div class="contact-row">
          <a href="tel:${e(tel(a.phone))}">${ICON.phone}Call</a>
          <a href="sms:${e(tel(a.phone))}">${ICON.text}Text</a>
          <a href="mailto:${e(a.email)}">${ICON.mail}Email</a>
        </div>`;
  }
  function stars(n) { return '★★★★★'.slice(0, Math.round(n)) + '☆☆☆☆☆'.slice(0, 5 - Math.round(n)); }
  function tel(p) { return String(p || '').replace(/[^\d+]/g, ''); }

  const sections = {
    contact() {
      return `<section class="sec">${contactButtons()}</section>`;
    },
    video() {
      const src = PL.videoEmbed(S.video.url);
      const inner = src
        ? `<iframe src="${e(src)}${S.video.captions ? (src.includes('?') ? '&' : '?') + 'cc_load_policy=1' : ''}" title="Video message from ${e(S.agent.name)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>`
        : `<div class="video-empty"><span class="play">${ICON.play}</span><span style="font-size:14px;font-weight:600">A 60-second hello from ${e(S.agent.name.split(' ')[0])}</span><span style="font-size:12px;color:var(--soft)">Add a YouTube or Vimeo link in the editor to show a real video here.</span></div>`;
      return `<section class="sec"><h2>A quick hello</h2><div class="video">${inner}</div></section>`;
    },
    reviews() {
      const g = S.reviews.google, z = S.reviews.zillow;
      if (!g.connected && !z.connected) return '';
      const n = g.show === 'all' ? S.reviews.items.length : Number(g.show || 3);
      const items = g.connected ? S.reviews.items.slice(0, n) : [];
      return `<section class="sec"><div class="card reviews">
        <div class="sec-head"><h2>Reviews</h2>${g.connected ? '<span class="pill" style="color:var(--green);background:var(--green-bg)">Imported from Google · synced daily</span>' : ''}</div>
        ${g.connected ? `<div class="rating"><b>${e(g.rating)}</b><div><div class="stars" style="font-size:18px">${stars(g.rating)}</div><span class="muted" style="font-size:12px">${e(g.count)} Google reviews${z.connected ? ` · ${e(z.rating)} on Zillow (${e(z.count)})` : ''}</span></div></div>` : `<div class="rating"><b>${e(z.rating)}</b><span class="muted" style="font-size:12px">${e(z.count)} Zillow reviews</span></div>`}
        ${items.map((r) => `<div class="review"><div class="sec-head"><b style="font-size:13px">${e(r.who)}</b><span class="stars" style="font-size:12px">${stars(r.stars)}</span></div><p>${e(r.text)}</p><span class="muted" style="font-size:12px">${e(r.source)} · ${e(r.when)}</span></div>`).join('')}
        <div class="two"><a class="btn" href="https://www.google.com/maps" target="_blank" rel="noopener">See all on Google</a><a class="btn btn-dark" href="https://www.google.com/maps" target="_blank" rel="noopener">Leave a review</a></div>
      </div></section>`;
    },
    portals() {
      const p = S.portals;
      const list = [['Zillow', p.zillow, S.reviews.zillow.connected ? `Agent profile · ${S.reviews.zillow.count} reviews` : 'Agent profile'], ['Homes.com', p.homes, 'Agent profile'], ['Realtor.com', p.realtor, 'Agent profile']]
        .filter(([, u]) => PL.safeUrl(u));
      if (!list.length) return '';
      return `<section class="sec"><h2>Find me on</h2>${list.map(([n, u, s]) => `<a class="portal" href="${e(PL.safeUrl(u))}" target="_blank" rel="noopener"><div><b>${e(n)}</b><span>${e(s)}</span></div>${ICON.out}</a>`).join('')}</section>`;
    },
    homes() {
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
      return `<section class="sec about"><h2>About me</h2><div class="card" style="padding:16px"><p>${e(S.agent.bio)}</p></div></section>`;
    },
    openhouse() {
      return `<section class="sec"><div class="oh">
        <h3 style="font-size:17px;font-weight:600">At one of my open houses?</h3>
        <p>Sign in to get the disclosure packet and new listings like this one.</p>
        <form id="ohForm"><label class="sr-only" for="ohName">Name</label><input id="ohName" required placeholder="Your name"><label class="sr-only" for="ohContact">Email or phone</label><input id="ohContact" required placeholder="Email or phone"><button class="btn btn-primary" type="submit">Sign in</button></form>
      </div></section>`;
    }
  };

  function render() {
    isDesk = mq.matches;
    document.body.classList.toggle('desk', isDesk);
    const a = S.agent;
    const on = S.sections.filter((x) => x.on && sections[x.id]);
    const contactOn = on.some((x) => x.id === 'contact');
    const hero = `
      <header class="hero"><div class="hero-in">
        <div class="hero-top"><span class="brand">${ICON.house}Porchlight</span><span class="pill" style="background:rgba(255,255,255,.12)">Demo · sample data</span></div>
        <div class="hero-id"><div class="avatar" aria-hidden="true">${e(PL.initials(a.name))}</div>
          <div><h1>${e(a.name)}</h1><span class="sub">${e(a.title)}</span><span class="sub">${e(a.brokerage)} · ${e(a.area)}</span></div></div>
        <div class="stats">
          <div class="stat"><b>${e(a.homesSold)}</b><span>homes sold</span></div>
          <div class="stat"><b>${S.reviews.google.connected ? e(S.reviews.google.rating) + '<span style="color:var(--amber)">★</span>' : '—'}</b><span>${S.reviews.google.connected ? e(S.reviews.google.count) + ' reviews' : 'reviews'}</span></div>
          <div class="stat"><b>${e(a.years)} yrs</b><span>in Connecticut</span></div>
        </div>
        ${isDesk && contactOn ? `<div class="hero-actions">${contactButtons()}</div>` : ''}
      </div></header>`;
    const foot = `<footer class="foot"><b>${e(a.brokerage)}</b><span>[BROKERAGE ADDRESS] · [BROKER PHONE]</span><span>${e(a.name)}, CT License ${e(a.license)}</span><span>Sold homes matched to CT OPM real estate sales records where available. Reviews shown word for word.</span></footer>`;
    let bodyHtml;
    if (isDesk) {
      const main = on.filter((x) => MAIN.includes(x.id)).map((x) => sections[x.id]()).join('');
      const side = on.filter((x) => !MAIN.includes(x.id) && x.id !== 'contact').map((x) => sections[x.id]()).join('');
      bodyHtml = `<div class="desk-cols"><div class="desk-main">${main}</div><aside class="desk-side">${side}</aside></div>`;
    } else {
      bodyHtml = on.map((x) => sections[x.id]()).join('');
    }
    document.getElementById('app').innerHTML = hero + bodyHtml + foot;
    if (map) { map.remove(); map = null; }
    wire();
  }

  function filtered() {
    const q = ui.q.trim().toLowerCase();
    return S.homes.filter((h) => (ui.filter === 'all' || h.status === ui.filter) && (!q || (h.address + ' ' + h.town).toLowerCase().includes(q)));
  }

  function renderHomes() {
    const list = filtered();
    const cnt = document.getElementById('homeCount');
    if (!cnt) return;
    cnt.textContent = list.length + (list.length === 1 ? ' home' : ' homes');
    document.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.f === ui.filter)));
    let sel = list.find((h) => h.id === ui.sel) || list[0];
    ui.sel = sel ? sel.id : null;
    const price = (h) => (h.status === 'sold' && !S.map.showSold) ? 'Sold' : PL.money(h.price);
    document.getElementById('selCard').innerHTML = sel ? `<div class="sel-card">
      <div class="thumb">${sel.photo ? `<img src="${e(sel.photo)}" alt="">` : ICON.home}</div>
      <div class="meta">
        <span class="st" style="color:${sel.status === 'soon' ? 'var(--amber-dark)' : PL.statusColor[sel.status]}">${PL.statusLabel[sel.status]}${sel.date ? ' · ' + e(new Date(sel.date + 'T12:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' })) : ''}</span>
        <span class="price">${e(price(sel))}</span>
        <b style="font-size:13px">${e(sel.address)}, ${e(sel.town)}</b>
        <span class="muted" style="font-size:12px">${[sel.beds && sel.beds + ' bd', sel.baths && sel.baths + ' ba', sel.sqft && Number(sel.sqft).toLocaleString() + ' sq ft'].filter(Boolean).join(' · ')}</span>
        ${sel.verified ? `<span class="verified">Verified sale · CT public record${sel.side ? ' · ' + e(sel.side) : ''}</span>` : sel.side ? `<span class="muted" style="font-size:12px">${e(sel.side)}</span>` : ''}
        ${sel.note ? `<span style="font-size:12px;font-weight:600;color:var(--amber-dark)">${e(sel.note)}</span>` : ''}
        ${PL.safeUrl(sel.link) ? `<a href="${e(PL.safeUrl(sel.link))}" target="_blank" rel="noopener" style="font-size:12px;font-weight:600">View listing</a>` : ''}
      </div></div>` : '<p class="muted" style="margin:0;font-size:14px">No homes match that search.</p>';
    document.getElementById('homeList').innerHTML = list.map((h) => `<button class="row" data-id="${e(h.id)}"><span class="dot" style="background:${PL.statusColor[h.status]}"></span><span class="grow"><b>${e(h.address)}, ${e(h.town)}</b><small>${PL.statusLabel[h.status]}${h.beds ? ' · ' + e(h.beds) + ' bd' : ''}${h.baths ? ' · ' + e(h.baths) + ' ba' : ''}</small></span><span class="pr">${e(h.status === 'sold' && !S.map.showSold ? '' : PL.short(h.price))}</span></button>`).join('');
    document.querySelectorAll('.row').forEach((r) => r.addEventListener('click', () => { ui.sel = r.dataset.id; renderHomes(); }));
    drawMarkers(list, sel);
  }

  function drawMarkers(list, sel) {
    const el = document.getElementById('map');
    if (!el || typeof L === 'undefined') return;
    if (!map) {
      map = L.map(el, { scrollWheelZoom: false, attributionControl: true }).setView([41.29, -72.69], 11);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
      markerLayer = L.layerGroup().addTo(map);
      map._plFit = true;
    }
    markerLayer.clearLayers();
    const pts = [];
    list.forEach((h) => {
      if (typeof h.lat !== 'number' || typeof h.lng !== 'number') return;
      const label = h.status === 'soon' ? 'Soon' : (h.status === 'sold' && !S.map.showSold ? 'Sold' : PL.short(h.price));
      const icon = L.divIcon({ className: '', html: `<span class="pin${sel && sel.id === h.id ? ' sel' : ''}" style="background:${PL.statusColor[h.status]};color:${PL.statusText[h.status]}">${e(label)}</span>`, iconSize: [0, 0] });
      const m = L.marker([h.lat, h.lng], { icon, title: h.address + ', ' + h.town, keyboard: true, zIndexOffset: sel && sel.id === h.id ? 1000 : 0 });
      m.on('click', () => { ui.sel = h.id; renderHomes(); });
      markerLayer.addLayer(m);
      pts.push([h.lat, h.lng]);
    });
    if (map._plFit && pts.length) {
      map.fitBounds(pts, { padding: [36, 36], maxZoom: 14 });
    }
  }

  function vcard() {
    const a = S.agent;
    const v = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + a.name, 'N:' + a.name.split(' ').slice(-1)[0] + ';' + a.name.split(' ').slice(0, -1).join(' ') + ';;;', 'ORG:' + a.brokerage, 'TITLE:' + a.title, 'TEL;TYPE=CELL:' + a.phone, 'EMAIL:' + a.email, 'URL:' + location.href.split('#')[0], 'END:VCARD'].join('\r\n');
    const url = URL.createObjectURL(new Blob([v], { type: 'text/vcard' }));
    const link = document.createElement('a');
    link.href = url; link.download = a.name.replace(/\s+/g, '-') + '.vcf';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function toast(msg) {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  function wire() {
    const sb = document.getElementById('saveBtn');
    if (sb) sb.addEventListener('click', () => { vcard(); sb.textContent = 'Saved to contacts'; sb.classList.add('done'); });
    const q = document.getElementById('q');
    if (q) { q.value = ui.q; q.addEventListener('input', () => { ui.q = q.value; renderHomes(); }); }
    document.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => { ui.filter = c.dataset.f; renderHomes(); }));
    const f = document.getElementById('ohForm');
    if (f) f.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const s = PL.load();
      s.leads = s.leads || [];
      s.leads.unshift({ name: document.getElementById('ohName').value, contact: document.getElementById('ohContact').value, at: new Date().toISOString() });
      PL.save(s); S = s;
      f.reset();
      toast("Thanks! You're signed in.");
    });
    renderHomes();
  }

  mq.addEventListener('change', () => render());
  window.addEventListener('storage', (ev) => { if (ev.key === PL_KEY) { S = PL.load(); render(); } });
  window.addEventListener('message', (ev) => { if (ev.origin === location.origin && ev.data === 'pl-refresh') { S = PL.load(); render(); } });
  render();
})();
