(function () {
  const e = PL.esc;
  let S = PL.load();
  const dlg = document.getElementById('dlg');
  const body = document.getElementById('dlgBody');
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const META = {
    contact: { ico: 'Tel', sub: () => 'Save contact, call, text, email', edit: 'profile' },
    video: { ico: 'Vid', isNew: true, sub: () => PL.videoEmbed(S.video.url) ? 'Video linked' + (S.video.captions ? ' · captions on' : '') : 'No video yet', edit: 'video' },
    reviews: { ico: 'G', isNew: true, sub: () => [S.reviews.google.connected ? `Google ${S.reviews.google.rating}★ (${S.reviews.google.count})` : 'Google not connected', S.reviews.zillow.connected ? `Zillow ${S.reviews.zillow.rating}★` : ''].filter(Boolean).join(' · '), edit: 'reviews' },
    portals: { ico: 'Z', isNew: true, sub: () => ['zillow', 'homes', 'realtor'].filter((k) => PL.safeUrl(S.portals[k])).length + ' of 3 profiles linked', edit: 'portals' },
    homes: { ico: 'Map', isNew: true, sub: () => `${S.homes.length} homes · ${S.map.showSearch ? 'search on' : 'search off'} · ${S.map.showMap ? 'map on' : 'list only'}`, edit: 'map' },
    about: { ico: 'Me', sub: () => (S.agent.bio || 'No bio yet').slice(0, 70), edit: 'profile' },
    openhouse: { ico: 'In', sub: () => `${(S.leads || []).length} sign-ins`, edit: 'leads' }
  };

  function save(msg) {
    PL.save(S);
    ['preview', 'deskFrame'].forEach((id) => {
      const fr = document.getElementById(id);
      if (!fr || !fr.getAttribute('src')) return;
      try { fr.contentWindow.postMessage('pl-refresh', location.origin); } catch (err) { fr.src = fr.src; }
    });
    renderAll();
    if (msg) toast(msg);
  }
  function toast(msg) {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  function renderAll() {
    $('#navName').textContent = S.agent.name;
    $('#navAv').textContent = PL.initials(S.agent.name);
    const slug = S.agent.name.toLowerCase().split(' ')[0].replace(/[^a-z]/g, '');
    $('#pageMeta').textContent = `porchlight.app/${slug} · ${S.homes.length} homes · ${(S.leads || []).length} open house sign-ins`;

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

    $('#propList').innerHTML = S.homes.length ? S.homes.map((h) => `<div class="card block">
      <span class="ico" style="background:${PL.statusColor[h.status]};color:${PL.statusText[h.status]}">${h.status === 'soon' ? 'CS' : PL.statusLabel[h.status][0]}</span>
      <span class="grow"><b>${e(h.address)}, ${e(h.town)}</b><small>${PL.statusLabel[h.status]} · ${e(PL.money(h.price))}${h.verified ? ' · verified CT record' : ''}</small></span>
      <button class="btn btn-sm" data-delhome="${e(h.id)}" aria-label="Remove ${e(h.address)}">Remove</button>
    </div>`).join('') : '<div class="card empty">No properties yet.</div>';

    const leads = S.leads || [];
    $('#leadCount').textContent = leads.length ? leads.length + ' total' : '';
    $('#leadList').innerHTML = leads.length ? leads.slice(0, 20).map((l) => `<div class="card block"><span class="ico">In</span><span class="grow"><b>${e(l.name)}</b><small>${e(l.contact)} · ${e(new Date(l.at).toLocaleString())}</small></span></div>`).join('') : '<div class="card empty">No sign-ins yet. Try the open house form on the client page.</div>';
  }

  document.addEventListener('click', (ev) => {
    const t = ev.target.closest('button');
    if (!t) return;
    if (t.dataset.up) { const i = +t.dataset.up; [S.sections[i - 1], S.sections[i]] = [S.sections[i], S.sections[i - 1]]; save(); }
    else if (t.dataset.down) { const i = +t.dataset.down; [S.sections[i + 1], S.sections[i]] = [S.sections[i], S.sections[i + 1]]; save(); }
    else if (t.dataset.toggle) { const s = S.sections[+t.dataset.toggle]; s.on = !s.on; save((s.on ? 'Showing ' : 'Hiding ') + s.label); }
    else if (t.dataset.edit) open(t.dataset.edit);
    else if (t.dataset.delhome) { S.homes = S.homes.filter((h) => h.id !== t.dataset.delhome); save('Property removed'); }
  });
  $('#addContentBtn').addEventListener('click', () => open('types'));
  $('#quickAdd').addEventListener('click', () => open('property'));
  $('#addProp2').addEventListener('click', () => open('property'));
  $('#resetBtn').addEventListener('click', () => { if (confirm('Reset the demo to its sample data?')) { PL.reset(); S = PL.load(); save('Demo reset'); } });
  $('#dlgClose').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
  window.addEventListener('storage', (ev) => { if (ev.key === PL_KEY) { S = PL.load(); renderAll(); } });

  /* Desktop preview */
  const deskDlg = document.getElementById('deskDlg');
  const stage = document.getElementById('deskStage');
  const deskFrame = document.getElementById('deskFrame');
  function fitDesk() {
    const w = Math.max(1280, stage.clientWidth);
    const scale = stage.clientWidth / w;
    deskFrame.style.width = w + 'px';
    deskFrame.style.transform = `scale(${scale})`;
    deskFrame.style.height = Math.ceil(stage.clientHeight / scale) + 'px';
  }
  function setPv(desk) {
    $('#pvPhone').setAttribute('aria-pressed', String(!desk));
    $('#pvDesk').setAttribute('aria-pressed', String(desk));
  }
  $('#pvDesk').addEventListener('click', () => {
    $('#deskSlug').textContent = S.agent.name.toLowerCase().split(' ')[0].replace(/[^a-z]/g, '');
    if (!deskFrame.getAttribute('src')) deskFrame.src = 'profile.html';
    else deskFrame.contentWindow.postMessage('pl-refresh', location.origin);
    deskDlg.showModal(); setPv(true); requestAnimationFrame(fitDesk);
  });
  $('#pvPhone').addEventListener('click', () => { if (deskDlg.open) deskDlg.close(); setPv(false); });
  $('#deskClose').addEventListener('click', () => deskDlg.close());
  deskDlg.addEventListener('close', () => setPv(false));
  if (window.ResizeObserver) new ResizeObserver(() => { if (deskDlg.open) fitDesk(); }).observe(stage);

  function switchHtml(id, label, sub, on) {
    return `<button class="switch" role="switch" aria-checked="${!!on}" data-sw="${id}"><span><b style="font-size:14px">${e(label)}</b><small>${e(sub)}</small></span><span class="track"></span></button>`;
  }
  function wireSwitches(root) {
    $$('[data-sw]', root).forEach((b) => b.addEventListener('click', () => b.setAttribute('aria-checked', String(b.getAttribute('aria-checked') !== 'true'))));
  }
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

  const panels = {
    types: {
      title: 'Add content',
      html: () => [
        ['property', 'Add', 'Add a property', 'Address in, sale details from CT records', true],
        ['video', 'Vid', 'Video message', 'Link a YouTube or Vimeo intro video', true],
        ['reviews', 'G', 'Google & Zillow reviews', 'Import and sync your reviews', true],
        ['portals', 'Z', 'Portal profiles', 'Zillow, Homes.com and Realtor.com links', true],
        ['map', 'Map', 'Property map', 'Searchable, filterable map of your homes', true],
        ['profile', 'Me', 'About me & contact', 'Bio, phone, email, license', false],
        ['leads', 'In', 'Open house sign-in', 'See who signed in', false]
      ].map(([k, ico, n, d, isNew]) => `<button class="type-btn" data-go="${k}"><span class="ico${isNew ? ' new' : ''}">${ico}</span><span style="flex:1"><b>${e(n)}</b><small>${e(d)}</small></span>${isNew ? '<span class="badge-new">NEW</span>' : ''}</button>`).join(''),
      wire: () => $$('[data-go]', body).forEach((b) => b.addEventListener('click', () => open(b.dataset.go)))
    },

    property: {
      title: 'Add a property',
      html: () => `
        <p>Type the street address and town, then look it up. We search Connecticut's public real estate sales records (state data currently runs through September 2024). No match? Fill in the details yourself.</p>
        <div class="lookup">
          <label class="field">Street address<input id="pAddr" placeholder="e.g. 14 Saltmarsh Ln" autocomplete="off"></label>
          <label class="field" style="flex:0 1 160px">Town<input id="pTown" placeholder="e.g. Guilford" autocomplete="off"></label>
          <button class="btn btn-dark" id="pLook">Look up</button>
        </div>
        <div id="pMatches"></div>
        <div class="field">Status${segHtml('status', [['sold', 'Sold'], ['active', 'Active'], ['soon', 'Coming Soon']], 'sold')}</div>
        <div id="pSide" class="field">Which side did you represent?${segHtml('side', [['Listing side', 'Listing side'], ['Buyer side', 'Buyer side']], 'Listing side')}</div>
        <label class="note-warn" id="pSoon" hidden><input type="checkbox" id="pSoonOk"><span>I have a signed listing agreement and a SmartMLS Coming Soon Addendum. This home will show "Coming Soon" with no showings until it goes active.</span></label>
        <div class="grid2">
          <label class="field"><span id="pPriceLbl">Sale price</span><input id="pPrice" inputmode="numeric" placeholder="$"></label>
          <label class="field"><span id="pDateLbl">Sale date</span><input id="pDate" type="date"></label>
        </div>
        <div class="grid3">
          <label class="field">Beds<input id="pBeds" inputmode="decimal"></label>
          <label class="field">Baths<input id="pBaths" inputmode="decimal"></label>
          <label class="field">Sq ft<input id="pSqft" inputmode="numeric"></label>
        </div>
        <label class="field">Listing page link (optional)<input id="pLink" type="url" placeholder="https://yourbrokerage.com/listing/..."></label>
        <label class="field">Short note (optional)<input id="pNote" placeholder="e.g. Open house Sun 1–3 PM" maxlength="60"></label>
        <div class="drop" id="pDrop">
          <b>Photo (optional)</b>
          <span class="muted">Only a photo you took or have a license to use.</span>
          <input type="file" id="pPhoto" accept="image/*" aria-label="Choose a photo">
          <img id="pPrev" alt="" hidden>
        </div>
        <p class="status-msg" id="pMsg" role="status"></p>
        <div class="actions"><button class="btn" id="pCancel">Cancel</button><button class="btn btn-primary" id="pSave">Add to my map</button></div>`,
      wire: () => {
        const found = { verified: false, lat: null, lng: null, photo: '' };
        const msg = $('#pMsg', body);
        const updStatus = (st) => {
          $('#pSide', body).hidden = st !== 'sold';
          $('#pSoon', body).hidden = st !== 'soon';
          $('#pPriceLbl', body).textContent = st === 'sold' ? 'Sale price' : 'List price';
          $('#pDateLbl', body).textContent = st === 'sold' ? 'Sale date' : st === 'soon' ? 'Goes active on' : 'Listed on';
        };
        wireSegs(body, (name, v) => { if (name === 'status') updStatus(v); });
        $('#pCancel', body).addEventListener('click', () => dlg.close());
        $('#pLook', body).addEventListener('click', async () => {
          const addr = $('#pAddr', body).value.trim(), town = $('#pTown', body).value.trim();
          const box = $('#pMatches', body);
          if (!addr || !town) { msg.textContent = 'Enter a street address and a town first.'; return; }
          msg.textContent = 'Searching Connecticut sales records…';
          box.innerHTML = '';
          try {
            const rows = await ctLookup(addr, town);
            msg.textContent = '';
            if (!rows.length) { box.innerHTML = '<div class="match"><b style="font-size:13px">No recorded sale found.</b><span style="font-size:12px" class="muted">That\'s normal for recent sales and active listings. Fill in the details below.</span></div>'; return; }
            box.innerHTML = `<div class="match"><b style="font-size:12px;color:var(--green)">Found in CT OPM real estate sales records. Pick the right sale:</b>${rows.map((r, i) => `<button data-row="${i}"><b>${e(titleCase(r.address))}, ${e(r.town)}</b><br><span class="muted">${e(PL.money(Math.round(+r.saleamount)))} · ${e((r.daterecorded || '').slice(0, 10))} · ${e(r.residentialtype || r.propertytype || '')}</span></button>`).join('')}</div>`;
            $$('[data-row]', box).forEach((b) => b.addEventListener('click', () => {
              const r = rows[+b.dataset.row];
              $('#pAddr', body).value = titleCase(r.address);
              $('#pTown', body).value = r.town;
              $('#pPrice', body).value = Math.round(+r.saleamount);
              $('#pDate', body).value = (r.daterecorded || '').slice(0, 10);
              found.verified = true;
              const c = r.geo_coordinates && r.geo_coordinates.coordinates;
              if (c && c.length === 2) { found.lng = +c[0]; found.lat = +c[1]; }
              box.innerHTML = `<div class="match"><b style="font-size:13px;color:var(--green)">Matched: ${e(PL.money(Math.round(+r.saleamount)))} on ${e((r.daterecorded || '').slice(0, 10))}</b><span class="muted" style="font-size:12px">This home will show a "Verified sale · CT public record" badge. Add beds, baths and square footage below.</span></div>`;
            }));
          } catch (err) {
            msg.textContent = "Couldn't reach the state records right now. Fill in the details below.";
          }
        });
        $('#pPhoto', body).addEventListener('change', async (ev) => {
          const f = ev.target.files && ev.target.files[0];
          if (!f) return;
          try { found.photo = await shrink(f); const im = $('#pPrev', body); im.src = found.photo; im.hidden = false; }
          catch (err) { msg.textContent = "That photo couldn't be read."; }
        });
        $('#pSave', body).addEventListener('click', async () => {
          const status = segVal('status');
          const address = $('#pAddr', body).value.trim(), town = $('#pTown', body).value.trim();
          if (!address || !town) { msg.textContent = 'Add the street address and town.'; return; }
          if (status === 'soon' && !$('#pSoonOk', body).checked) { msg.textContent = 'Confirm the Coming Soon addendum to list this home as Coming Soon.'; return; }
          const link = $('#pLink', body).value.trim();
          if (link && !PL.safeUrl(link)) { msg.textContent = 'The listing link should start with https://'; return; }
          msg.textContent = 'Placing it on the map…';
          let lat = found.lat, lng = found.lng;
          if (lat == null) { const g = await geocode(address, town); lat = g[0]; lng = g[1]; }
          const h = {
            id: 'u' + Date.now(), status, address, town,
            price: Number(String($('#pPrice', body).value).replace(/[^\d.]/g, '')) || null,
            date: $('#pDate', body).value || '',
            beds: $('#pBeds', body).value.trim(), baths: $('#pBaths', body).value.trim(),
            sqft: Number(String($('#pSqft', body).value).replace(/[^\d]/g, '')) || '',
            side: status === 'sold' ? segVal('side') : '',
            verified: status === 'sold' && found.verified,
            note: $('#pNote', body).value.trim(), link, photo: found.photo, lat, lng
          };
          S.homes.unshift(h);
          if (!PL.save(S)) { h.photo = ''; save(address + ' added (photo too large to keep in the demo)'); }
          else save(address + ' added to your map');
          dlg.close();
        });
      }
    },

    video: {
      title: 'Video message',
      html: () => `
        <p>Paste a YouTube or Vimeo link to a short intro video. Recording right in the app would come in the full version.</p>
        <label class="field">Video link<input id="vUrl" type="url" placeholder="https://www.youtube.com/watch?v=..." value="${e(S.video.url)}"></label>
        <div class="vid" id="vPrev"></div>
        ${switchHtml('captions', 'Show captions', 'Turns on captions where the video has them', S.video.captions)}
        <div class="actions"><button class="btn" id="vClear">Remove video</button><button class="btn btn-primary" id="vSave">Save video</button></div>`,
      wire: () => {
        wireSwitches(body);
        const inp = $('#vUrl', body), pv = $('#vPrev', body);
        const upd = () => { const src = PL.videoEmbed(inp.value.trim()); pv.innerHTML = src ? `<iframe src="${e(src)}" title="Video preview" allowfullscreen></iframe>` : (inp.value.trim() ? 'That link isn\'t a YouTube or Vimeo video.' : 'Your video preview shows here.'); };
        inp.addEventListener('input', upd); upd();
        $('#vClear', body).addEventListener('click', () => { S.video.url = ''; save('Video removed'); dlg.close(); });
        $('#vSave', body).addEventListener('click', () => {
          if (inp.value.trim() && !PL.videoEmbed(inp.value.trim())) { pv.textContent = 'Use a YouTube or Vimeo link.'; return; }
          S.video = { url: inp.value.trim(), captions: swVal('captions') }; save('Video saved'); dlg.close();
        });
      }
    },

    reviews: {
      title: 'Import reviews',
      html: () => {
        const g = S.reviews.google, z = S.reviews.zillow;
        return `
        <p>In the demo, connecting loads sample reviews. In the real product, the agent signs in with the Google account that manages their Business Profile and reviews sync daily. Zillow connects through Zillow's Reviews API.</p>
        <div class="card" style="padding:14px;display:flex;flex-direction:column;gap:10px">
          ${switchHtml('google', 'Google reviews', g.connected ? `Connected · ${g.rating}★ · ${g.count} reviews` : 'Not connected', g.connected)}
          <div class="field">How many to show${segHtml('show', [['3', 'Newest 3'], ['5', 'Newest 5'], ['all', 'All']], g.show)}</div>
          <p>Reviews show word for word, newest first, with a link back to Google. Individual reviews can't be edited or hidden.</p>
        </div>
        ${switchHtml('zillow', 'Zillow reviews', z.connected ? `Connected · ${z.rating}★ · ${z.count} reviews` : 'Not connected', z.connected)}
        <div class="actions"><button class="btn btn-primary" id="rSave">Save</button></div>`;
      },
      wire: () => {
        wireSwitches(body); wireSegs(body);
        $('#rSave', body).addEventListener('click', () => {
          S.reviews.google.connected = swVal('google'); S.reviews.google.show = segVal('show') || '3';
          S.reviews.zillow.connected = swVal('zillow');
          save('Reviews updated'); dlg.close();
        });
      }
    },

    portals: {
      title: 'Zillow, Homes.com & Realtor.com',
      html: () => `
        <p>Paste your agent profile links. They show as buttons under "Find me on." Leave one blank to hide it.</p>
        <label class="field">Zillow profile<input id="z" type="url" value="${e(S.portals.zillow)}" placeholder="https://www.zillow.com/profile/..."></label>
        <label class="field">Homes.com profile<input id="hm" type="url" value="${e(S.portals.homes)}" placeholder="https://www.homes.com/real-estate-agents/..."></label>
        <label class="field">Realtor.com profile<input id="rl" type="url" value="${e(S.portals.realtor)}" placeholder="https://www.realtor.com/realestateagents/..."></label>
        <p class="status-msg" id="poMsg" role="status"></p>
        <div class="actions"><button class="btn btn-primary" id="poSave">Save links</button></div>`,
      wire: () => {
        $('#poSave', body).addEventListener('click', () => {
          const v = { zillow: $('#z', body).value.trim(), homes: $('#hm', body).value.trim(), realtor: $('#rl', body).value.trim() };
          const bad = Object.values(v).find((u) => u && !PL.safeUrl(u));
          if (bad) { $('#poMsg', body).textContent = 'Links should start with https://'; return; }
          S.portals = v; save('Profile links saved'); dlg.close();
        });
      }
    },

    map: {
      title: 'Property map',
      html: () => `
        <p>${S.homes.length} homes on your map · ${S.homes.filter((h) => h.status === 'sold').length} sold, ${S.homes.filter((h) => h.status === 'active').length} active, ${S.homes.filter((h) => h.status === 'soon').length} coming soon.</p>
        ${switchHtml('showSold', 'Show sold prices', 'Uses the recorded sale price', S.map.showSold)}
        ${switchHtml('showSearch', 'Show search bar', 'Visitors search by town or street', S.map.showSearch)}
        ${switchHtml('showMap', 'Show map', 'Turn off for a simple list', S.map.showMap)}
        <div class="actions"><button class="btn" id="mAdd">+ Add a property</button><button class="btn btn-primary" id="mSave">Save</button></div>`,
      wire: () => {
        wireSwitches(body);
        $('#mAdd', body).addEventListener('click', () => open('property'));
        $('#mSave', body).addEventListener('click', () => { S.map = { showSold: swVal('showSold'), showSearch: swVal('showSearch'), showMap: swVal('showMap') }; save('Map settings saved'); dlg.close(); });
      }
    },

    profile: {
      title: 'Profile & contact',
      html: () => {
        const a = S.agent;
        const f = (id, label, val, type = 'text') => `<label class="field">${label}<input id="a_${id}" type="${type}" value="${e(val)}"></label>`;
        return `<div class="grid2">${f('name', 'Name', a.name)}${f('title', 'Title', a.title)}${f('brokerage', 'Brokerage', a.brokerage)}${f('area', 'Area served', a.area)}${f('phone', 'Phone', a.phone, 'tel')}${f('email', 'Email', a.email, 'email')}${f('license', 'CT license #', a.license)}${f('homesSold', 'Homes sold', a.homesSold)}${f('years', 'Years in business', a.years)}</div>
          <label class="field">About me<textarea id="a_bio" maxlength="600">${e(a.bio)}</textarea></label>
          <div class="actions"><button class="btn btn-primary" id="aSave">Save</button></div>`;
      },
      wire: () => {
        $('#aSave', body).addEventListener('click', () => {
          ['name', 'title', 'brokerage', 'area', 'phone', 'email', 'license', 'homesSold', 'years', 'bio'].forEach((k) => { S.agent[k] = $('#a_' + k, body).value.trim(); });
          save('Profile saved'); dlg.close();
        });
      }
    },

    leads: {
      title: 'Open house sign-ins',
      html: () => {
        const l = S.leads || [];
        return l.length ? l.map((x) => `<div class="card block"><span class="grow"><b>${e(x.name)}</b><small>${e(x.contact)} · ${e(new Date(x.at).toLocaleString())}</small></span></div>`).join('') + '<div class="actions"><button class="btn" id="lClear">Clear sign-ins</button></div>' : '<p>No sign-ins yet. Open the client page and try the open house form.</p>';
      },
      wire: () => { const c = $('#lClear', body); if (c) c.addEventListener('click', () => { S.leads = []; save('Sign-ins cleared'); dlg.close(); }); }
    }
  };

  function open(key) {
    const p = panels[key];
    if (!p) return;
    $('#dlgTitle').textContent = p.title;
    body.innerHTML = p.html();
    p.wire();
    if (!dlg.open) dlg.showModal();
    body.scrollTop = 0;
  }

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
    const rows = await res.json();
    return rows.filter((r) => +r.saleamount > 0);
  }

  async function geocode(address, town) {
    try {
      const url = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ format: 'json', limit: '1', countrycodes: 'us', q: `${address}, ${town}, Connecticut` });
      const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
      if (res.ok) { const j = await res.json(); if (j[0]) return [+j[0].lat, +j[0].lon]; }
    } catch (err) { /* fall through */ }
    const c = PL.townCenters[town.toLowerCase()] || [41.29, -72.69];
    return [c[0] + (Math.random() - 0.5) * 0.02, c[1] + (Math.random() - 0.5) * 0.03];
  }

  function shrink(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const scale = Math.min(1, 640 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
      img.src = url;
    });
  }

  renderAll();
})();
