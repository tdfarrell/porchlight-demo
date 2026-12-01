/* Porchlight demo: shared data store (localStorage). All sample data is fictional. */
const PL_KEY = 'porchlight-demo-v1';

const PL_DEFAULT = {
  agent: {
    name: 'Jordan Ellis',
    title: 'Licensed Real Estate Salesperson',
    brokerage: 'Harbor & Elm Realty',
    area: 'Shoreline CT',
    phone: '(203) 555-0147',
    email: 'jordan@example.com',
    license: 'RES.0000000',
    homesSold: 38,
    years: 12,
    bio: "I've helped shoreline families buy and sell for twelve years. I answer my phone, I know the flood zones, and I'll tell you straight what your house is worth."
  },
  sections: [
    { id: 'contact', label: 'Quick contact', on: true },
    { id: 'video', label: 'Video message', on: true },
    { id: 'reviews', label: 'Reviews', on: true },
    { id: 'portals', label: 'Find me on', on: true },
    { id: 'homes', label: 'Property map', on: true },
    { id: 'about', label: 'About me', on: true },
    { id: 'openhouse', label: 'Open house sign-in', on: true }
  ],
  video: { url: '', captions: true },
  reviews: {
    google: { connected: true, rating: 4.9, count: 64, show: 3 },
    zillow: { connected: false, rating: 5.0, count: 48 },
    items: [
      { who: 'Sample reviewer A.', when: '2 weeks ago', stars: 5, source: 'Google', text: 'Jordan priced our house right the first time and we had two offers in a week.' },
      { who: 'Sample reviewer M.', when: '1 month ago', stars: 5, source: 'Google', text: 'Patient through a dozen showings and knew every flood zone question cold.' },
      { who: 'Sample reviewer T.', when: '3 months ago', stars: 5, source: 'Google', text: 'Made our first purchase feel manageable from offer to closing.' },
      { who: 'Sample reviewer K.', when: '5 months ago', stars: 5, source: 'Google', text: 'Great communication. We always knew what was happening and what came next.' },
      { who: 'Sample reviewer R.', when: '8 months ago', stars: 4, source: 'Google', text: 'Knows the shoreline market well and negotiated hard on the inspection items.' }
    ]
  },
  portals: {
    zillow: 'https://www.zillow.com/',
    homes: 'https://www.homes.com/',
    realtor: 'https://www.realtor.com/'
  },
  map: { showSold: true, showSearch: true, showMap: true },
  homes: [
    { id: 'h1', status: 'sold', price: 685000, date: '2026-10-14', address: '14 Saltmarsh Ln', town: 'Guilford', beds: 3, baths: 2.5, sqft: 2140, side: 'Listing side', verified: true, lat: 41.2745, lng: -72.6790 },
    { id: 'h2', status: 'sold', price: 1150000, date: '2026-09-02', address: '9 Heron Point', town: 'Madison', beds: 4, baths: 3, sqft: 3020, side: 'Buyer side', verified: true, lat: 41.2700, lng: -72.5960 },
    { id: 'h3', status: 'sold', price: 512500, date: '2026-08-19', address: '77 Mill Pond Ct', town: 'Branford', beds: 3, baths: 2, sqft: 1680, side: 'Listing side', verified: true, lat: 41.2860, lng: -72.8050 },
    { id: 'h4', status: 'sold', price: 799000, date: '2026-06-30', address: '18 Granite Bay Dr', town: 'Guilford', beds: 4, baths: 2.5, sqft: 2600, side: 'Buyer side', verified: true, lat: 41.3010, lng: -72.6950 },
    { id: 'h5', status: 'active', price: 749000, date: '2026-11-18', address: '31 Beacon Hill Rd', town: 'Guilford', beds: 4, baths: 2.5, sqft: 2460, note: 'Open house Sun 1–3 PM', lat: 41.2925, lng: -72.6640 },
    { id: 'h6', status: 'active', price: 879000, date: '2026-11-25', address: '5 Tidewater Way', town: 'Madison', beds: 4, baths: 3, sqft: 2810, lat: 41.2850, lng: -72.6150 },
    { id: 'h7', status: 'soon', price: 595000, date: '2026-12-05', address: '112 Orchard View', town: 'Branford', beds: 3, baths: 2, sqft: 1920, note: 'Goes active Dec 5 · no showings yet', lat: 41.2990, lng: -72.7900 }
  ]
};

const PL = {
  load() {
    try {
      const raw = localStorage.getItem(PL_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* storage unavailable */ }
    return JSON.parse(JSON.stringify(PL_DEFAULT));
  },
  save(state) {
    try { localStorage.setItem(PL_KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  },
  reset() {
    try { localStorage.removeItem(PL_KEY); } catch (e) { /* ignore */ }
  },
  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },
  money(n) {
    if (!n && n !== 0) return '';
    return '$' + Number(n).toLocaleString('en-US');
  },
  short(n) {
    if (!n) return '—';
    if (n >= 1000000) return '$' + (n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 2).replace(/\.?0+$/, '') + 'M';
    return '$' + Math.round(n / 1000) + 'K';
  },
  safeUrl(u) {
    try {
      const url = new URL(u, location.href);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
    } catch (e) { return ''; }
  },
  statusLabel: { sold: 'Sold', active: 'Active', soon: 'Coming Soon' },
  statusColor: { sold: '#14213D', active: '#1D6B4A', soon: '#F2B544' },
  statusText: { sold: '#FFFFFF', active: '#FFFFFF', soon: '#14213D' },
  initials(name) {
    return String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  },
  videoEmbed(u) {
    if (!u) return '';
    let m = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/);
    if (m) return 'https://www.youtube-nocookie.com/embed/' + m[1];
    m = u.match(/vimeo\.com\/(\d+)/);
    if (m) return 'https://player.vimeo.com/video/' + m[1];
    return '';
  },
  /* Approximate town centers, used when an address can't be geocoded. */
  townCenters: {
    branford: [41.2795, -72.8151], guilford: [41.2890, -72.6818], madison: [41.2795, -72.5984],
    'east haven': [41.2762, -72.8684], 'new haven': [41.3083, -72.9279], clinton: [41.2787, -72.5276],
    westbrook: [41.2854, -72.4476], 'old saybrook': [41.2918, -72.3762], 'north branford': [41.3276, -72.7673],
    milford: [41.2223, -73.0565], stamford: [41.0534, -73.5387], norwalk: [41.1177, -73.4082],
    fairfield: [41.1408, -73.2613], westport: [41.1415, -73.3579], hartford: [41.7658, -72.6734],
    'west hartford': [41.7621, -72.7420], 'new london': [41.3557, -72.0995], mystic: [41.3543, -71.9665]
  }
};
