/* Porchlight backend client (Supabase). Pages load assets/config.js and assets/vendor/supabase.js first. */
const DB = (function () {
  const cfg = window.PL_CONFIG || {};
  const ready = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase && window.supabase.createClient);
  const sb = ready ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'porchlight-auth' }
  }) : null;
  const BUCKET = 'media';
  const AGENT_COLS = 'slug,name,email,brokerage,photo,status,owner_id,profile,invited_at,created_at,updated_at';

  function check(res) {
    if (res.error) {
      const err = new Error(friendly(res.error.message || String(res.error)));
      err.raw = res.error; throw err;
    }
    return res.data;
  }
  function friendly(m) {
    if (/Invalid login credentials/i.test(m)) return 'That email and password don\'t match.';
    if (/already registered|already been registered/i.test(m)) return 'There\'s already a login with that email. Sign in instead.';
    if (/Password should be at least/i.test(m)) return 'Use a password with at least 8 characters.';
    if (/row-level security|permission denied/i.test(m)) return 'You don\'t have permission to do that.';
    if (/duplicate key.*agents_pkey/i.test(m)) return 'That page address is taken.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Couldn\'t reach the server. Check your connection.';
    return m;
  }

  return {
    ready,
    sb,
    publicUrl(path) { return cfg.supabaseUrl + '/storage/v1/object/public/' + BUCKET + '/' + path; },
    pathFromUrl(url) {
      const pre = cfg.supabaseUrl + '/storage/v1/object/public/' + BUCKET + '/';
      return typeof url === 'string' && url.startsWith(pre) ? decodeURIComponent(url.slice(pre.length)) : '';
    },

    /* ---- auth ---- */
    async user() { const { data } = await sb.auth.getSession(); return data.session ? data.session.user : null; },
    async signIn(email, password) { return check(await sb.auth.signInWithPassword({ email, password })); },
    async signUp(email, password) { return check(await sb.auth.signUp({ email, password })); },
    async signOut() { await sb.auth.signOut(); },
    async isAdmin() { const r = await sb.rpc('is_admin'); return !r.error && r.data === true; },
    async updatePassword(password) { return check(await sb.auth.updateUser({ password })); },

    /* ---- agents ---- */
    async getAgent(slug) { return check(await sb.from('agents').select(AGENT_COLS).eq('slug', slug).maybeSingle()); },
    async listAgents() { return check(await sb.from('agents').select(AGENT_COLS).order('updated_at', { ascending: false })); },
    async myAgents() { return check(await sb.rpc('my_agents')); },
    async createAgent(row) { return check(await sb.from('agents').insert(row).select(AGENT_COLS).single()); },
    async updateAgent(slug, fields) { return check(await sb.from('agents').update(fields).eq('slug', slug).select(AGENT_COLS).single()); },
    async deleteAgent(slug) { return check(await sb.from('agents').delete().eq('slug', slug)); },

    /* ---- invites ---- */
    async newInvite(slug) {
      const bytes = new Uint8Array(12); crypto.getRandomValues(bytes);
      const code = Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
      check(await sb.from('invites').upsert({ slug, code, created_at: new Date().toISOString() }));
      return code;
    },
    async hasInvite(slug) { const d = check(await sb.from('invites').select('slug,created_at').eq('slug', slug).maybeSingle()); return d; },
    async claim(slug, code) { return check(await sb.rpc('claim_invite', { p_slug: slug, p_code: code })); },

    /* ---- files ---- */
    async upload(path, blob) {
      check(await sb.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: blob.type || undefined, cacheControl: '31536000' }));
      return this.publicUrl(path);
    },
    async removeFiles(paths) { if (paths.length) check(await sb.storage.from(BUCKET).remove(paths)); },
    async listAll(prefix) {
      const out = [];
      const walk = async (dir) => {
        const items = check(await sb.storage.from(BUCKET).list(dir, { limit: 1000 }));
        for (const it of items) {
          const p = dir ? dir + '/' + it.name : it.name;
          if (it.id === null || it.metadata == null) await walk(p); else out.push(p);
        }
      };
      await walk(prefix);
      return out;
    },

    /* ---- settings & leads ---- */
    async settings() {
      const d = check(await sb.from('settings').select('google_maps_key,admin_email').eq('id', 1).maybeSingle());
      return { googleMapsKey: (d && d.google_maps_key) || '', adminEmail: (d && d.admin_email) || '' };
    },
    async saveSettings(s) { return check(await sb.from('settings').update({ google_maps_key: s.googleMapsKey, admin_email: s.adminEmail, updated_at: new Date().toISOString() }).eq('id', 1)); },
    async leads(slug) { return check(await sb.from('leads').select('id,name,contact,home,created_at').eq('agent_slug', slug).order('created_at', { ascending: false }).limit(200)); },
    async deleteLead(id) { return check(await sb.from('leads').delete().eq('id', id)); },

    /* Light REST calls for public pages (no sign-in needed). */
    async publicFetch(path, opts = {}) {
      const headers = { apikey: cfg.supabaseKey, 'Content-Type': 'application/json', ...(opts.headers || {}) };
      if (/^eyJ/.test(cfg.supabaseKey)) headers.Authorization = 'Bearer ' + cfg.supabaseKey;
      return fetch(cfg.supabaseUrl + '/rest/v1/' + path, { ...opts, headers });
    }
  };
})();
