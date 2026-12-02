/* Porchlight: tiny GitHub client for the browser.
   The repo is the database: JSON under data/, uploads under media/.
   Writes need a fine-grained personal access token with Contents: read & write on this repo only. */
const GH = (function () {
  const TOKEN_KEY = 'porchlight-gh-token';
  const REPO_KEY = 'porchlight-gh-repo';
  const API = 'https://api.github.com';
  let branchCache = null;

  function detectRepo() {
    try {
      const saved = localStorage.getItem(REPO_KEY);
      if (saved) return saved;
    } catch (e) { /* ignore */ }
    const m = location.hostname.match(/^([\w-]+)\.github\.io$/i);
    const seg = location.pathname.split('/').filter(Boolean)[0];
    if (m && seg) return m[1] + '/' + seg;
    return 'tdfarrell/porchlight-demo';
  }

  const gh = {
    get repo() { return detectRepo(); },
    setRepo(r) { try { localStorage.setItem(REPO_KEY, r); } catch (e) { /* ignore */ } branchCache = null; },
    get token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } },
    setToken(t) { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ } branchCache = null; },
    signedIn() { return !!gh.token; },

    async api(path, opts = {}) {
      const res = await fetch(API + path, {
        ...opts,
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(gh.token ? { Authorization: 'Bearer ' + gh.token } : {}),
          ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
          ...(opts.headers || {})
        },
        cache: 'no-store'
      });
      if (!res.ok) {
        let msg = res.status + ' ' + res.statusText;
        try { const j = await res.json(); if (j.message) msg = j.message; } catch (e) { /* ignore */ }
        const err = new Error(msg); err.status = res.status; throw err;
      }
      return res.status === 204 ? null : res.json();
    },

    /* Confirms the token works and can write to the repo. Returns repo info. */
    async verify() {
      const r = await gh.api('/repos/' + gh.repo);
      if (!r.permissions || !r.permissions.push) throw new Error("This key can read the repo but can't save changes. Give it Contents: Read and write.");
      branchCache = r.default_branch;
      return r;
    },

    async branch() {
      if (!branchCache) branchCache = (await gh.api('/repos/' + gh.repo)).default_branch || 'main';
      return branchCache;
    },

    /* Read a text/JSON file fresh from the repo (not the Pages cache). Returns null if missing. */
    async readJSON(path) {
      try {
        const b = await gh.branch();
        const j = await gh.api('/repos/' + gh.repo + '/contents/' + encodePath(path) + '?ref=' + encodeURIComponent(b));
        const bytes = Uint8Array.from(atob(j.content.replace(/\n/g, '')), (c) => c.charCodeAt(0));
        return JSON.parse(new TextDecoder().decode(bytes));
      } catch (e) {
        if (e.status === 404) return null;
        throw e;
      }
    },

    async listTree(prefix) {
      const b = await gh.branch();
      const ref = await gh.api('/repos/' + gh.repo + '/git/ref/heads/' + encodeURIComponent(b));
      const commit = await gh.api('/repos/' + gh.repo + '/git/commits/' + ref.object.sha);
      const tree = await gh.api('/repos/' + gh.repo + '/git/trees/' + commit.tree.sha + '?recursive=1');
      return tree.tree.filter((t) => t.type === 'blob' && t.path.startsWith(prefix)).map((t) => t.path);
    },

    /* One commit with many changes.
       files: [{ path, text }] or [{ path, blob }] or [{ path, delete: true }] */
    async commit(files, message, attempt = 0) {
      const repo = '/repos/' + gh.repo;
      const b = await gh.branch();
      const ref = await gh.api(repo + '/git/ref/heads/' + encodeURIComponent(b));
      const base = await gh.api(repo + '/git/commits/' + ref.object.sha);
      const entries = [];
      for (const f of files) {
        if (!safePath(f.path)) throw new Error('Refusing to write to ' + f.path);
        if (f.delete) { entries.push({ path: f.path, mode: '100644', type: 'blob', sha: null }); continue; }
        const content = f.blob ? await blobToBase64(f.blob) : textToBase64(f.text);
        const blob = await gh.api(repo + '/git/blobs', { method: 'POST', body: JSON.stringify({ content, encoding: 'base64' }) });
        entries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      const tree = await gh.api(repo + '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha, tree: entries }) });
      const commit = await gh.api(repo + '/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: tree.sha, parents: [ref.object.sha] }) });
      try {
        await gh.api(repo + '/git/refs/heads/' + encodeURIComponent(b), { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
      } catch (e) {
        if (e.status === 422 && attempt < 2) return gh.commit(files, message, attempt + 1); // someone saved at the same time: retry on top
        throw e;
      }
      return commit.sha;
    }
  };

  function encodePath(p) { return p.split('/').map(encodeURIComponent).join('/'); }
  function safePath(p) {
    return typeof p === 'string' && !p.includes('..') && !p.startsWith('/') && /^(data|media)\/[\w.\-/]+$|^[a-z0-9-]+\/index\.html$/.test(p);
  }
  function textToBase64(s) {
    const bytes = new TextEncoder().encode(s);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(new Error("Couldn't read that file."));
      r.readAsDataURL(blob);
    });
  }
  return gh;
})();
