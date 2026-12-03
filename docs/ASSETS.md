# Dashboard Assets

- `ui/public/uganda-flag.png` (`126x64` @2x retina, displayed at `63x32` px; transparent RGBA PNG):
  - Source: user-provided image (`Pasted_image__2_-removebg-preview.png`); licence to be confirmed by the project owner.
  - Processing: cropped to non-transparent bounding box + 2 px padding (`689x147`), cropped to the left waving crane panel (`42%` width, `289x147`), resized with Pillow `LANCZOS` to `126x64` (`2x` for `32px` display height), and given a subtle 1 px `30%`-opacity white outer edge so the black stripe separates cleanly from the `#0b3948` header background (WCAG contrast of the raw black stripe against `#0b3948` was `1.50:1`).

- `ui/public/uganda-flag-ribbon.png` (`654x192` @2x retina for `~96px` header, `10,039` bytes / `9.8 KB`; transparent RGBA/palette PNG):
  - Source: user-provided image (`Glossy Wavy Uganda Flag Ribbon.png`, `2172x724`, RGBA, bbox `(13, 19, 2142, 644)`, untracked in `.gitignore`); licence to be confirmed by the project owner.
  - Processing: cropped to non-transparent bounding box, resized with Pillow `LANCZOS` to `654x192`, and quantized/optimized with Pillow to `9.8 KB` (`< 60 KB`).

- `ui/public/uganda-districts.geojson` (`146,329` bytes / `142.9 KB`, `137` Uganda districts), rendered via the shared `ui/src/components/shared/UgandaDistrictMapCanvas.jsx` component on both `:8481` (`UgandaMapCard.jsx`) and `:8482` (`PbmsDashboard.jsx`):
  - Source: geoBoundaries gbOpen `UGA` `ADM3` (note: in geoBoundaries UGA, `ADM1` = 4 regions, `ADM2` = 151 counties, **`ADM3` = 137 districts**).
  - Exact URL: `https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/UGA/ADM3/geoBoundaries-UGA-ADM3_simplified.geojson`
  - Boundary ID / Build Date: `UGA-ADM3-73843447` (`Nov 02, 2026`).
  - License: `CC0 1.0 Universal` (geoBoundaries gbOpen attribution: `Boundaries: geoBoundaries gbOpen UGA (CC BY 4.0)`).
  - Processing: simplified via pure-Python Douglas-Peucker (`eps=0.008`, 4-decimal rounding) and normalized `properties.name = shapeName` for ECharts.
  - SHA-256: `620d873d2a88dc5a5cdbc23be799ca729fdcd453ea3215f6ccbdd0e232635c59`.
  - GeoJSON District Aliases (canonical mapping in `queries.GEOJSON_DISTRICT_ALIASES` & `PbmsDashboard.jsx` `nameMap`):
    - `Kalanga` -> `Kalangala`
    - `Kitagwenga` -> `Kitagwenda`
    - `Rubirzi` -> `Rubirizi`
    - `Madi Okollo` -> `Madi-Okollo`
    - Ignored non-district feature: `Lake Victoria` (filtered from map registration).
    - Cities without polygons (e.g. `Arua City`) remain unmapped and appear in the Expand table with a `(no polygon)` note.
  - Inline sidebar silhouette (`ui/src/config/ugandaSilhouette.js`): simplified SVG path derived directly from `ui/public/uganda-districts.geojson` (no extra asset file).
