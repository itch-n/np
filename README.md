# National Parks Tracker

An interactive map visualization of U.S. National Parks visits, built with D3.js.

**Live site:** https://itch-n.github.io/np

## What it does

- Renders every U.S. National Park as a circular emblem on an Albers USA projection (including territories)
- Animates a chronological reveal of visited parks with a stamp effect on page load
- Year filter to explore visits by year, synced across the map and visits table
- Shows a visits table below the map with cancellation stamps and visit photos
- Hover (or tap on mobile) any park emblem to see its name and state

## Tech stack

- [D3.js v6](https://d3js.org/) - map rendering, data binding, animation
- [TopoJSON](https://github.com/topojson/topojson) - US state/nation geometry
- [geo-albers-usa-territories](https://github.com/rveciana/geo-albers-usa-territories) - projection that includes AK, HI, PR, VI, AS
- Plain HTML/CSS/ES modules - no build step

## Running locally

Because the app uses ES modules and fetches local JSON, it needs an HTTP server:

```sh
npx serve .
# or
python3 -m http.server
```

Then open `http://localhost:3000` (or whatever port is shown).

## Project structure

```
data/
  parks.json       # all national parks - name, parkCode, lat/lng, state
  visits.json      # visit records - parkCode, date, image paths

img/
  np/              # park emblem PNGs, one per park (named by parkCode)
  cancellations/   # cancellation stamp PNGs, one per visit
  visits/          # visit photos, one per visit

js/
  main.js          # map rendering, animation, visits table
  tooltip.js       # hover/touch tooltip interactions
  svgFilters.js    # SVG filter definitions (inset shadow, drop shadow)

css/
  style.css
```

## Technical notes

### Safari SVG filter compositor caching

The replay button resets all park emblems from their "visited" state (drop shadow) back to "unvisited" (inset shadow) before re-running the animation. This reset is trivial in every browser except Safari, which has a bug: when an SVG element is promoted to a GPU compositor layer due to a CSS filter, Safari caches that layer and does not invalidate it when the filter changes - even when `getComputedStyle()` correctly reports the new value. The style engine knows about the change; the compositor ignores it.

Several approaches were attempted and failed:

- **Double `requestAnimationFrame`** - the compositor cache is not flushed between frames
- **`getBoundingClientRect()` before RAF** - forces a layout flush but not a paint
- **CSS class toggling instead of attribute mutation** - goes through a different code path but hits the same compositor cache

The fix is to set `filter: none` as an inline style after the reset. An inline style overrides CSS and represents a genuine filter change that the compositor cannot cache-skip. The inline style is then removed in the next RAF (restoring the CSS inset-shadow), and the animation starts one RAF after that.

This was diagnosed by adding `getComputedStyle(el).filter` logging at each stage, which confirmed the computed value was correct throughout - ruling out every other possible cause and pointing directly to the compositor layer.



**Checklist:**

- [ ] Add entry to `data/visits.json`
- [ ] Add cancellation stamp image: `img/cancellations/YYYYMMDD-{parkCode}.png`
- [ ] Add visit photo: `img/visits/YYYYMMDD-{parkCode}.{ext}`
- [ ] If the park is not yet in `data/parks.json`, add it (rare - only needed for a newly designated park)

### 1. Update `data/visits.json`

Append a new object to the array. Fields:

| Field               | Type   | Description |
|---------------------|--------|-------------|
| `parkCode`          | string | 4-letter NPS park code (lowercase), e.g. `"yose"` |
| `date`              | string | ISO date `"YYYY-MM-DD"` |
| `cancellationImage` | string | Path from project root: `"img/cancellations/YYYYMMDD-{parkCode}.png"` |
| `visitImage`        | string | `"../img/visits/YYYYMMDD-{parkCode}.{ext}"`, or `"null"` if no photo - see notes below |

```json
{
  "parkCode": "grca",
  "date": "2026-05-10",
  "cancellationImage": "img/cancellations/20260510-grca.png",
  "visitImage": "../img/visits/20260510-grca.jpg"
}
```

> **Why `../img/visits/` and not `img/visits/`?**
> `visitImage` ends up in a CSS custom property (`--visit-bg-image`) consumed by `background-image: var(--visit-bg-image)` inside `css/style.css`. Browsers resolve `url()` values relative to the stylesheet that consumes them, so the path must be relative to the `css/` directory. `../img/visits/` navigates one level up from `css/` to the project root, then into `img/visits/`. Using `img/visits/` would resolve to `css/img/visits/` and break.
>
> `cancellationImage` is set via an `<img src>` attribute in JavaScript, which resolves from the document root, so it needs no `../` prefix.
>
> **No photo?** Set `visitImage` to the string `"null"` and omit the image file. The card background will simply be blank.

Chronological order is conventional but not required.

### 2. Add the cancellation stamp image

- **Path:** `img/cancellations/YYYYMMDD-{parkCode}.png`
- **Format:** PNG with transparent background
- **Dimensions:** 160x160px (2x for the 80px display size)
- The rubber cancellation stamp from the park's passport stamp, displayed as the primary visual in the visit card

Use `scripts/clean_stamps.py` via `uv run` - it sends the photo to Gemini to strip the background and remove any overlapping text, then applies the park's official regional colour.

```sh
# Name the raw photo YYYYMMDD-{parkCode}.ext, copy to scripts/, then:
GEMINI_API_KEY=your_key uv run scripts/clean_stamps.py
# Review the _clean.png output, rename, move to img/cancellations/
```

The script auto-selects the colour from `PARK_REGION` in the script. Pass `--color RRGGBB` to override for parks not yet mapped.

To recolor all existing stamps (e.g. after updating `PARK_REGION`):

```sh
uv run scripts/clean_stamps.py --recolor
```

NPS passport regional colours:

| Region | Colour | Hex |
|---|---|---|
| North Atlantic | Brown | `#A0522D` |
| Mid-Atlantic | Light Blue | `#9BCBEB` |
| National Capital | Red | `#E13833` |
| Southeast | Pink | `#C73977` |
| Midwest | Yellow | `#FFFF00` |
| Southwest | Black | `#1C1C1C` |
| Rocky Mountain | Gold | `#DAA520` |
| Western | Green | `#009E54` |
| Pacific NW & Alaska | Dark Blue | `#00008B` |

### 3. Add the visit photo

- **Path:** `img/visits/YYYYMMDD-{parkCode}.{ext}` (jpg, jpeg, or png)
- **Dimensions:** 500px wide, height flexible - the image is cropped from the center via `background-size: cover`, so only the middle strip is visible at card height (92px). Landscape or square crops work best; tall portrait images lose most of their content.
- Used as a blurred background image on the visit card, revealed on hover
- **Tip:** To make photos pop, apply a gentle filter before saving: `magick input.jpg -brightness-contrast 3x18 -modulate 100,140,100 -unsharp 0x0.6+0.5+0 output.jpg` (boosts contrast, saturation, and adds light sharpening)

### 4. Adding a new park (rare)

All current U.S. National Parks are already in `data/parks.json`. Only needed if a new park has been designated.

Fields: `name`, `parkCode` (4-letter lowercase NPS code), `latitude`, `longitude`, `state` (2-letter abbreviation).

The data originated from the [NPS Developer API](https://developer.nps.gov/api/v1/parks) (free API key required, stored locally as `NPS_API_KEY` in `.env`). The API returns `fullName` and `states` (comma-separated); they were simplified to `name` and the primary `state` for this project. To look up coordinates or the park code for a new park, query:

```
https://developer.nps.gov/api/v1/parks?parkCode={code}&api_key=YOUR_KEY
```

If coordinates need adjustment to avoid overlap or water placement, document the original value in a `_comment` field:

```json
{
  "name": "Pinnacles National Park",
  "parkCode": "pinn",
  "latitude": "36.49029208",
  "longitude": "-119.1813607",
  "state": "CA",
  "_comment": "shifted slightly west so it's not in water. long was -121.1813607"
}
```

You must also add a park emblem image at `img/np/{parkCode}.png` (288x309px PNG). Without it the park will silently disappear from the map - the code hides missing emblems rather than showing a broken image.

If official emblem art isn't available yet, generate a placeholder with Gemini: pass two or three existing emblems from the same region as style references, ask for the same shield layout with the park name and "NATIONAL PARK • {STATE}", then flood-fill the white background to transparent and resize to 288x309. Replace it once the official art is out.

Alaska, Hawaii, and territory parks are automatically rendered at a smaller radius - no special handling needed.

The header counter total is derived from `parks.json` at runtime - no manual update needed.
