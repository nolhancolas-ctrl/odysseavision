# Local watermark studio

Admin route: `/admin/watermark`. Batches contain up to 100 unique photos.
Photos and custom logos stay in the current browser session. Only configured
website logos are fetched; source images and generated files are never uploaded.
Reloading or leaving the page clears the session.

## Settings and selection

- The empty state has a drop zone. After importing photos it becomes a compact
  add button and counter. Dropping additional photos onto that row also works.
- Desktop photo list and options have independent scroll containers. Below
  1280 px they stack and use normal page scrolling.
- Selecting a thumbnail updates the main preview. More settings opens a native
  modal dialog, with the preview on the left and controls on the right. At narrow
  widths the dialog stacks vertically. Escape, Done and the close button dismiss
  it and restore focus to the opener.
- Logo selection comes from SEO, initially using the website default owner.
  Photo appearance starts with the shared website photo defaults: 14% of the
  shorter edge, white, 62% opacity, bottom-right, proportional edge margin.
  Website display-only pixel clamps are not applied to full-resolution exports.
- Position, size, opacity, margin and tone are stored per photo. Apply to all is
  explicit; Reset this photo restores website defaults. Changing a photo clears
  only its generated output. Choosing another logo or export settings clears all
  outputs but preserves every photo's placement.
- Compression, output format, resizing and metadata preservation apply to the
  batch. Completed, unchanged outputs are reused when processing remaining photos.
- Processing and ZIP generation lock editing and importing. Selection remains
  available. Stopping finishes the current photo and keeps completed exports.

## Rendering and formats

`watermarkBatch.ts` owns pure selection/edit/output transitions.
`watermarkStudio.ts` supplies a single canvas renderer for preview and export,
image decoding, supported metadata handling and the local ZIP writer.
Previews are capped at 1400 pixels; downloads use the requested output dimensions.
Photos are processed sequentially and canvas memory is released after each export.
Thumbnail images load lazily.

Browser decoders determine supported input formats (HEIC/TIFF support varies).
JPEG/PNG/WebP are export formats. Original preserves those formats; other decoded
inputs become JPEG. PNG quality is lossless. Adding a watermark re-encodes pixels.
Available JPEG/PNG/WebP metadata is retained where supported, with EXIF orientation
normalized. Metadata preservation across format conversions is best-effort.

The ZIP uses stored entries to avoid recompressing encoded photos. Duplicate names
receive numbered suffixes. Archives approaching 4 GB are rejected with an actionable
message because the writer uses classic ZIP headers, not ZIP64.

## Regression checks

`npm run check:watermark` checks per-photo edits, output invalidation, selection,
duplicates, the 100-file cap, placement geometry and archive names.

`npm run test:watermark:browser` requires a local Playwright installation and browser.
An existing Playwright module can be supplied through `PLAYWRIGHT_MODULE`;
`WATERMARK_BROWSER_CHANNEL=chrome` selects an installed Chrome. The fixture bundles
the real components and CSS and needs no database, admin login or Vercel secrets.
It checks preview selection, persisted placements, exported pixels, processing and
ZIP download for 100 files, independent scroll areas, the compact add button,
mobile layout, dialog focus/scroll restoration, and absence of uploads.
