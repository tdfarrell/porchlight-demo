# Porchlight demo

A live, clickable demo of **Porchlight**, a digital business card for Connecticut real estate agents. It's a plain static site (HTML, CSS and JavaScript, no build step) hosted on GitHub Pages.

All people, listings and reviews in the demo are made up.

## Pages

| Page | What it shows |
| --- | --- |
| `index.html` | Short landing page with links to the two demo screens |
| `profile.html` | What a client sees after tapping the card. One column on phones; on screens 1024px and wider it switches to a desktop layout (header with contact panel, main column with video, map and list side by side, sidebar with reviews and links): save contact (downloads a real .vcf), video, reviews, portal links, a searchable and filterable property map, open house sign-in |
| `editor.html` | The agent's editor: reorder and hide sections, add properties, link a video, connect reviews, add Zillow/Homes.com/Realtor.com links, map settings, edit profile, see sign-ins. A live preview updates as you save, with Phone and Desktop preview modes |

## How data works

- Everything is stored in the visitor's browser (`localStorage`). The **Reset demo** button in the editor restores the sample data.
- **Add a property** looks up the address in the State of Connecticut's open [Real Estate Sales dataset](https://data.ct.gov/d/5mzw-sjtu) (OPM). A match fills in the sale price and date and adds a "Verified sale" badge. The state data lags; it currently covers sales through September 2024.
- New homes are placed on the map with OpenStreetMap's Nominatim geocoder, falling back to the town center.
- Maps use [Leaflet](https://leafletjs.com/) with OpenStreetMap tiles.
- Google and Zillow review imports are simulated in the demo.

## Running locally

Any static server works, for example:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Publishing

Settings → Pages → Build and deployment → Source: **Deploy from a branch**, Branch: **main**, folder **/ (root)**.
