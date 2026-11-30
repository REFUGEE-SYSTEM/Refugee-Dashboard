# Dashboard Assets

- `ui/public/uganda-flag.png` (`126x64` @2x retina, displayed at `63x32` px; transparent RGBA PNG):
  - Source: user-provided image (Pasted_image__2_-removebg-preview.png); licence to be confirmed by the project owner.
  - Processing: cropped to non-transparent bounding box + 2 px padding (`689x147`), cropped to the left waving crane panel (`42%` width, `289x147`), resized with Pillow `LANCZOS` to `126x64` (`2x` for `32px` display height), and given a subtle 1 px `30%`-opacity white outer edge so the black stripe separates cleanly from the `#0b3948` header background (WCAG contrast of the raw black stripe against `#0b3948` was `1.50:1`).
