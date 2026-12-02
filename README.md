# Porchlight prototype

A digital business card for Connecticut real estate agents. This repo is the whole prototype: a static site on GitHub Pages that also uses the repo itself as its database. There is no server.

- **Landing page:** `index.html`
- **Sandbox demo** (sample agent, saves in your browser only): `profile.html`, `editor.html`
- **Live agent pages:** `/<agent-slug>/` (for example `/jordan-ellis/`)
- **Admin console:** `/admin/`
- **Live editor:** `editor.html?a=<agent-slug>` (opened from the admin console)

## How it works

| Piece | Where it lives |
| --- | --- |
| Agent list | `data/agents.json` |
| Each agent's page data | `data/agents/<slug>/profile.json` |
| Headshots, home photos, videos | `media/<slug>/…` |
| Each agent's public page | `<slug>/index.html` (a small file that loads the shared page code) |
| Site settings (Google key, admin email) | `data/config.json` |

The admin console and editor save by committing to this repo through the GitHub API, using a key stored in the admin's browser. GitHub Pages then rebuilds, and the live page updates about a minute later.

## Setup (one time)

1. **Turn on GitHub Pages:** Settings → Pages → Deploy from a branch → `main`, `/ (root)`.
2. **Create an admin key:** GitHub → Settings → Developer settings → [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new).
   - Repository access: only `porchlight-demo`
   - Permissions: Repository → **Contents: Read and write** (nothing else)
   - Pick an expiration date. When it expires, make a new one and sign in again.
3. **Sign in:** open `/admin/`, paste the key.
4. **Settings → your email**, so invites tell agents where to reply.
5. **Optional, for live Google reviews:** in [Google Cloud Console](https://console.cloud.google.com/):
   - Create a project with billing on. Light use typically stays within Google's free monthly credit.
   - Enable **Maps JavaScript API** and **Places API (New)**.
   - Create an API key. Restrict it to websites `https://tdfarrell.github.io/porchlight-demo/*` and to those two APIs. Set a daily quota.
   - Paste it into admin Settings.

## Adding a test agent

1. Admin → **+ New agent** → name, email, brokerage. Their page is created right away.
2. **Edit page** → add headshot, contact info, license, video, homes, reviews and portal links → **Publish changes**.
3. **Invite** → opens your email app with their link and a list of what to send you.
4. **More → Copy link & QR code** for the NFC card or a printed QR.
5. **More → Turn page off / Delete agent** when testing is done.

## What's real and what isn't

- **Homes:** real. Address lookup checks the State of Connecticut's open [Real Estate Sales dataset](https://data.ct.gov/d/5mzw-sjtu). The state data lags by several months, so recent sales are entered by hand. Homes are placed on the map with OpenStreetMap's geocoder.
- **Photos and video:** real uploads. Photos are resized in the browser. Videos up to 90 MB are accepted; under 25 MB (about a minute at 720p) is best.
- **Google reviews:** live from Google Places when a key is set and the agent has a Google Business Profile. Otherwise, enter the rating, count and link by hand.
- **Zillow reviews:** rating, count and link entered by hand (Zillow's API needs their approval).
- **Open house sign-in:** opens the visitor's email app with a message to the agent. Storing sign-ins needs a real backend.
- **Agent logins:** not yet. Only the admin edits pages. Agent self-editing and email invites sent by the system need a real backend (for example Supabase).

## Limits of a GitHub-only backend

- Changes take about a minute to appear (Pages rebuild).
- Uploaded files stay in the repo's history even after deletion, so the repo grows. GitHub recommends keeping repos under 1 GB, and Pages has a soft limit of 100 GB of traffic a month. That's fine for a handful of test agents.
- Anyone can read the data files, because the repo and site are public. Don't put anything private in agent profiles.
- The admin key is stored in the browser. Use a fine-grained key limited to this repo, and sign out on shared computers.

## Running locally

```
python3 -m http.server 8000
```

Then open http://localhost:8000. On localhost the admin page asks for the repository name (`tdfarrell/porchlight-demo`).

Third-party code: [Leaflet](https://leafletjs.com/) (BSD-2-Clause) and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT) are included under `assets/vendor/`.
