# Porchlight prototype

A digital business card for Connecticut real estate agents. The site is static and hosted on GitHub Pages. Logins, agent data, files and open house sign-ins live in **Supabase**.

| Page | What it is |
| --- | --- |
| `index.html` | Landing page |
| `profile.html`, `editor.html` | Sandbox demo with a sample agent (saves in your browser only) |
| `/<agent-slug>/` | A live agent page, e.g. `/jordan-ellis/` |
| `login.html` | Sign in, or create a login from an invite link |
| `editor.html?a=<slug>` | Live editor (the agent who owns the page, or an admin) |
| `/admin/` | Admin console |

## How it fits together

- **Supabase database:** `agents` holds each agent's page (its `profile` column holds everything on the page). `invites` holds one-time invite codes. `leads` holds open house sign-ins. `settings` holds the Google key and admin email. `admins` lists admin logins.
- **Supabase storage:** the `media` bucket holds headshots, home photos and videos, in a folder per agent (`<slug>/…`). The upload limit is 50 MB per file.
- **Security:** row-level security rules in `supabase/setup.sql` enforce who can do what:
  - Anyone can view pages that are turned on.
  - An agent can edit only their own page, and can't change its address, status or owner.
  - Only admins can create, turn off or delete agents, read invite codes or change settings.
  - Visitors can add open house sign-ins, but only the agent and admins can read them.
- **Public keys:** `assets/config.js` holds the project URL and publishable key. Both are meant to be public.
- **Page addresses:** new agents need no files. GitHub Pages serves `404.html` for any unknown address, and that page loads the agent by its address.

## One-time setup

1. **Supabase → SQL Editor → New query:** paste all of `supabase/setup.sql` and click **Run**. It's safe to run again after updates.
2. **Supabase → Authentication → Sign In / Providers → Email:** turn **off** "Confirm email".
3. Open `login.html` on the site → **Create a login** with your email and a password.
4. Make that login the admin: in SQL Editor run
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'you@example.com';
   ```
5. Open `/admin/`. If it shows agents from the earlier GitHub-only version, click **Import now**.
6. **Settings:** add your email, and optionally a Google Maps API key for live Google reviews:
   - Enable **Maps JavaScript API** and **Places API (New)**.
   - Restrict the key to `https://tdfarrell.github.io/porchlight-demo/*` and to those two APIs.
   - Set a daily quota.

## Inviting a test agent

1. Admin → **+ New agent** (name, email, brokerage, optional photo).
2. **Invite** creates a private one-time link (valid 30 days) and drafts an email for you to send.
3. The agent opens the link, picks a password, and lands in the editor for **their page only**. Changes go live when they press **Publish changes**.
4. Later they sign in at `login.html`.
5. **Lost access?** Send a **New invite**. If they want to reuse the same email, first delete their old login in Supabase → Authentication → Users.
6. **More** menu: copy the link and QR code, turn a page off or on, remove an agent's access, or delete the agent with all their files.

## What's real

- **Homes:** address lookup against the State of Connecticut's [Real Estate Sales dataset](https://data.ct.gov/d/5mzw-sjtu) (it lags by several months). Homes are placed on the map with OpenStreetMap's geocoder.
- **Photos and video:** real uploads. Photos are resized in the browser. Videos are capped at 50 MB; under 25 MB loads best.
- **Google reviews:** live from Google Places with a key, or entered by hand.
- **Zillow:** rating and link entered by hand.
- **Open house sign-ins:** saved to the agent's list in the editor.

## Notes for testing

- Emails (invites) go from your own email app. Supabase's built-in email only reaches project members, so Porchlight doesn't depend on it.
- The free Supabase plan pauses a project after a week with no activity. Open the dashboard to wake it.
- Free plan storage is 1 GB, plenty for a few test agents.

## Running locally

`python3 -m http.server 8000`, then open http://localhost:8000. Agent addresses like `/jordan-ellis/` need a server that serves `404.html` for unknown paths, as GitHub Pages does.

Third-party code in `assets/vendor/`: [Leaflet](https://leafletjs.com/) (BSD-2-Clause), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT), [supabase-js](https://github.com/supabase/supabase-js) (MIT).
