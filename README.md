# Partitura

**PDF sheet music for Obsidian.**

Partitura is an Obsidian plugin for reading and annotating PDF sheet music. It is inspired by forScore, with an emphasis on portable, vault-native data.

The original PDF stays intact. Partitura stores annotations, page edits, bookmarks, and spread pairing in a versioned `.partitura.json` sidecar beside the score, so you can sync or back up your work with the PDF.

![Partitura showing the score library, a two-page spread of Carmina Burana with highlighted bass staves, and the practice audio player](Partitura.png)

## A note for every piece

Each musical work can have its own Obsidian note containing:

- Tags and properties for categorization
- Rehearsal notes and personal observations
- Performance history and concert references
- Links to the corresponding PDF score(s)

The PDF remains an ordinary file in the Obsidian vault. Partitura provides the dedicated environment for reading and working with the score.

## Backlinks connect scores to their context

Obsidian's backlink functionality provides a useful connection between notes and scores.

When a PDF is open in Partitura, the backlinks pane shows which Obsidian notes reference that particular file.

A single score can therefore be associated with multiple contexts without duplicating the document or its metadata.

For example, *O Carmina Burana* might be referenced by:

- A note about the musical work itself, containing tags and rehearsal notes.
- A note about the concert where the piece will be performed.

Both notes link to the same PDF. Partitura exposes these relationships through Obsidian's backlinks pane.

## Install for development

1. Clone this repository to `<vault>/.obsidian/plugins/partitura`. Partitura requires Obsidian 1.8.7 or later.
2. Run `npm install`.
3. Run `npm run verify`.
4. Enable Partitura under **Settings → Community plugins** in Obsidian.

## Find and open scores

- Right-click a vault PDF and choose **Open in Partitura**, or open a PDF and run **Partitura: Open active PDF in Partitura** from the command palette.
- To open PDFs in Partitura automatically, turn on **Settings → Partitura → Use Partitura as default PDF reader**. Links such as `[[Score.pdf#page=3]]` open directly to that page. This setting is off by default and changes future opens, not existing tabs. Use **Open in Obsidian PDF viewer** in the PDF context menu to override it for one PDF. Inline embeds and links to text selections still use the built-in viewer.
- Use the music icon in the Obsidian ribbon or **Partitura: Open score switcher** to search every PDF in the vault. The switcher shows recently opened PDFs first when the search box is empty.
- Browse the **Partitura scores** tab in the left sidebar and filter by title or folder. Run **Partitura: Show score library** to reopen the tab.

## Read and navigate

- Switch between **Continuous**, **Single page**, and **Two-page spread** from the toolbar or command palette. Partitura keeps your place when changing layouts and restores the last page and view mode when you reopen a score.
- Turn pages with the toolbar arrows, Left/Right Arrow, Page Up/Page Down, or the **Previous page** and **Next page** commands. Home and End jump to the first and last pages. In single-page and spread views, swipe or tap a page edge to turn pages with **Draw with finger** off. Spreads advance two pages at a time. To adjust how pages pair, right-click **Two-page spread** or run **Partitura: Toggle spread page pairing**.
- Open **Thumbnails** to jump to any page and see the current page highlighted. Use **Score bookmarks** to name the current page, jump to a saved page, or remove a bookmark. Bookmarks travel with the score’s annotation sidecar. The last page and view mode are stored in Partitura’s plugin data.
- Zoom from 50% to 300% with the toolbar, Ctrl/⌘ + Plus or Minus, or Ctrl + mouse wheel. Use Ctrl/⌘ + 0 to reset to 100%. On iPad, turn off **Draw with finger** to pinch zoom in any layout. Above 100%, drag with one finger to pan and use the toolbar arrows to turn pages in single-page or spread view.
- Choose **Enter fullscreen** in the toolbar or run **Partitura: Toggle fullscreen performance mode**. Fullscreen hides the audio player without interrupting playback. Apple Pencil annotation remains available, and Partitura requests a screen wake lock where supported. On mobile, the reader fills the Obsidian window, leaving system safe areas clear. Tap the **Exit fullscreen** icon in the upper right or press Escape to return to the regular view.

## Edit pages

Choose **Edit pages** (crop icon) in the toolbar or right-click a thumbnail. The editor shows the original page with your annotations.

1. Choose **This page** or **All pages**, then tap **↶ 90°** or **↷ 90°**. Each tap turns the selected pages relative to their current orientation, including removed pages when rotating the whole score. Existing crop edges turn with the music.
2. Straighten the current page with the ±15° slider, then drag the blue edges to trim margins. The scope selector affects only the rotation buttons. **Reset this page** clears its rotation, deskew and crop without changing whether it is removed.
3. Use **Remove page** to skip a page. Move between pages with the arrows or page list to edit several before applying. To bring a page back, select its **(removed)** entry and choose **Restore page**. Keep at least one page.
4. Choose **Apply** to save all changes or **Cancel** to discard them. Page edits are separate from ink undo/redo. Reopen the editor to reset or restore pages.

Thumbnails, annotations, bookmarks, and links keep their original PDF page numbers. Restore a removed page to use its bookmarks again. **Export flattened PDF** applies the crop and rotation and omits removed pages. Cropping hides content; it is not secure redaction. Page editing is unavailable for scores with experimental 4SB overlays.

## Annotate and export

- Use the pressure-sensitive **Pen**, translucent **Marker**, or positioned multiline **Text** tool with a mouse, stylus, or Apple Pencil. To place text, select **Text** and click or tap where it belongs. Enable **Draw with finger** in the toolbar or command palette to annotate by touch. Partitura remembers that setting.
- Choose independent color and width presets for **Pen** and **Marker** with the palette button. On desktop, you can also right-click either tool. Partitura remembers the presets and applies changes to new strokes.
- Right-click **Eraser** to switch between **Stroke eraser**, which removes whole strokes, and **Precision eraser**, which removes parts of strokes. Either mode can remove a text annotation near its placement point. Partitura remembers the selected mode.
- Use the toolbar or Ctrl/⌘ + Z to undo and Ctrl/⌘ + Shift + Z or Ctrl/⌘ + Y to redo. Annotations save automatically to the score’s sidecar, including when Obsidian goes into the background or the score closes.
- Use **Export flattened PDF** in the toolbar or **Partitura: Export flattened annotated PDF** to share the score with its Partitura annotations. The export creates `Score.annotated.pdf` beside the source PDF and uses the next available numbered name if needed. Large source PDFs require confirmation because export can use substantial memory.

## Practice audio

Open **Practice audio** from the music note in the score toolbar. Choose **Add track** to link an existing vault audio file. Once tracks are linked, use the track title menu to switch tracks, add another track, rename a label, or unlink a track while keeping its audio file.

The player can play, pause, seek, and change speed from 50% to 150% using presets. Playback stops when you close the score or open a different score in the same tab. Open **Audio markers** to name the current playback position, jump to a marker on the selected track, or remove a marker through **Manage markers…**. Markers control audio position independently of score pages. Enable **Play when selecting a marker** to start playback from the selected time.

**Record page turns.** Select the starting page and audio position, then choose **Audio markers → Record page turns**. Playback starts or continues. Turn pages normally, including backwards for repeats. Press **Recording page turns · Stop & save** before closing the score. This saves the starting page and subsequent changes without stopping playback. For a fresh take, choose **Replace page-turn recording…** and confirm. Record in one pass: revisiting an audio position adds turns at that time rather than erasing later turns.

**Follow or edit.** Saving enables **Audio markers → Automatic page turns**. Toggle it independently of playback; enable it again after switching tracks or reopening the score. Seeking in either direction follows the latest visible recorded page at or before the audio position. Before the first turn the page stays put. **Edit page turns…** lets you change seconds or original PDF pages and remove entries. Save to apply. Removed pages are skipped until restored.

Choose **♪ 0** beside playback speed to transpose the recording up or down by up to 12 semitones without changing the selected tempo. For example, choose **−2** to sing a whole tone lower. Choose **Original key** to reset. The first change prepares a temporary copy in memory; playback may briefly pause. Markers and A/B points use the original timeline. Switching tracks or closing the score resets the key. Neither the audio file nor the printed score changes.

Transposition requires a mono or stereo recording up to 10 minutes and 32 MiB, a supported decoder, and browser pitch preservation. Large shifts or extreme speeds can introduce audible artifacts.

To repeat a passage, open **A/B**, choose **Set A at current position**, move to the end of the passage, and choose **Set B at current position**. Setting A starts repeat immediately, using the existing B or the end of the track if B is unset. To repeat from the beginning, set B without setting A; A defaults to 0:00. The loop activates at the current playback speed. The timeline highlights the interval between A and B, and **A/B** uses the theme accent color when repeat is on. Use **Repeat A/B** to turn it off without losing the points, or **Clear A/B** to start over. Seeking outside the passage or switching tracks turns the loop off. Each track keeps its points until you close the score; they are not saved or synced. An open practice panel stays available in fullscreen. Loop transitions are not sample-accurate and their timing may vary by device and file format.

The active track shows its embedded MP3 cover when available. To limit memory use on mobile, artwork is skipped for MP3s over 8 MiB and for embedded images over 512 KiB or 1024 pixels on either side. Unsupported or missing artwork shows a music note instead. These limits do not affect playback.

iPad audio playback and BetterSync transfers have been verified. With variable-bitrate (VBR) MP3s, jumping to an audio marker can land at a different time than the one saved. Format support and pitch preservation depend on the device’s media engine.

For `Requiem.pdf`, the optional `Requiem.pdf.partitura-audio.json` sidecar stores track labels, relative file paths, time markers, and the PDF fingerprint. Sync or back up the sidecar with the PDF and audio files. If you move a score, move the audio sidecar with it. If a relative track path changes, add the track at its new location and unlink the old entry.

## Import a forScore archive (experimental, desktop)

Run **Partitura: Import forScore archive (.4sb, experimental)**, select a `.4sb` archive, and choose **Import test copy**. Partitura extracts score PDFs and preserves archive assets and metadata in a new folder under `Partitura Imports`. Review `Import report.md` in that folder for imported, skipped, and unresolved items, then open the extracted PDFs in Partitura.

The viewer can display matched PNG annotation overlays, supported text annotations, fine page rotation, and supported proportional portrait crops. Raster alignment is experimental. Setlists, audio links, `.4se` content, and other layout overrides are preserved as archive data where present. Flattened PDF export includes native Partitura annotations and omits imported layers and page adjustments. If an import is interrupted, its folder keeps an `Incomplete import.md` marker for review.

## Vault access and network use

Partitura lists vault file paths to find PDFs for the score library and switcher, and audio files for the track picker. Listing paths does not read the contents of every file. Partitura works with local vault files and does not send vault contents or telemetry to external services. Embedded cover art is read from the selected MP3, not downloaded.

### Why the Obsidian scorecard may report two network calls

The scorecard has reported **2 network calls** without identifying the call sites. The built bundle contains two `.request()` call sites, both part of the same local Screen Wake Lock feature:

- [`src/score-view.ts`](src/score-view.ts) calls `navigator.wakeLock.request("screen")` to keep the display awake in fullscreen performance mode.
- [`src/performance-wake-lock.ts`](src/performance-wake-lock.ts) calls `this.request()`, which invokes that same wake-lock callback.

Neither call makes a network request, opens a connection, or sends data. They are the likely source of the scorecard's false positive; the scorecard does not confirm the exact matches.

## Development

```sh
npm install
npm run verify
```

`npm run verify` runs the TypeScript check, automated tests, and production build.

## Rendering architecture

`PageSurface` owns the PDF canvas, ink canvas, pointer listeners, render task, and bitmap cleanup for one mounted page. `PageSurfaceManager` builds continuous, single, and spread layouts from the same cached PDF geometry. Continuous cold-open reads only the active page geometry, creates cheap estimated placeholders for the full scroll range, and corrects each placeholder when its page approaches the viewport. Viewport observation, bounded rendering, and distant-canvas eviction keep the active window small. Paged modes mount only the one or two visible surfaces and fit them to both viewport width and height. Zoom resizes the mounted surfaces in place, keeping the previous PDF bitmap visible until a sharp replacement is ready. Canvas dimensions and render concurrency remain bounded. `ThumbnailStrip` has its own lazy, single-task low-resolution queue and releases PDF.js page resources after each render. `NavigationController` owns the shared viewer state and all page transitions, while the score view coordinates annotations, tools, and input adapters without constructing PDF canvases directly.

In paged modes, Partitura prefetches nearby pages and can cache the entire document for small PDFs that fit its source and canvas memory budgets.

Flattened export rasterizes the transparent annotation layer at up to 2× resolution and places it over each original PDF page with `pdf-lib`. Because `pdf-lib` holds the source and complete output in memory, Partitura requires confirmation when the source reaches 64 MiB on mobile or 192 MiB on desktop.

Run **Partitura: Show render statistics** from the command palette while a score is active to inspect mounted surfaces, canvases, pixel area, render queues, cached geometries, estimated placeholders, cancellations, and the viewport-centered page.

On desktops with ample RAM, enable **Settings → Partitura → High-memory desktop cache** (or use the command palette toggle). Partitura then keeps recently rendered pages in each open score tab using an LRU cache. The configurable 256 MiB–2 GiB budget measures canvas backing stores per open tab. PDF.js resources and browser/GPU overhead are additional. Mobile always uses bounded viewport eviction.

## Annotation format

For a PDF named `Requiem.pdf`, Partitura creates `Requiem.partitura.json` when you edit pages, save annotations, change spread pairing, or add a bookmark. Coordinates and widths are normalized to the PDF page so annotations remain aligned at different display sizes. Partitura filters and simplifies incoming stroke samples, stores them as compact tuples, and queues saves in revision order.

Scores with audio page turns use **v10**. Update all devices to a build supporting v10 before recording. Sync the score sidecar, audio links and audio files together. Sequences use the linked relative audio path, not the display label. Unlinking keeps the sequence; linking the same path reuses it. Without sequences, the older format rules below still apply.

Partitura migrates older formats on load. Format v5 identifies the source PDF using its size and a fingerprint derived from its first and last 64 KiB to detect accidental replacement. Format v6 adds the spread-pairing offset. Format v7 adds named page bookmarks. Format v8 stores crop, deskew and page removal. Existing v8 sidecars open without any added rotation. A score with quarter turns uses v9; clearing all quarter turns returns it to v8 or earlier. Scores without page edits use v7 with bookmarks or v6 without them. **Update all devices to 0.9.14 or later before saving quarter turns.** Older versions cannot read v9 sidecars.

Partitura moves the annotation sidecar when you rename or move its PDF in Obsidian, provided the destination is free. If a PDF and its sidecar move together, a matching fingerprint lets Partitura update the stored path when reopened. A fingerprint mismatch blocks annotation edits to protect the existing sidecar.

## Roadmap

- [x] Add viewport-based lazy rendering for large scores and mobile memory limits
- [x] Establish shared continuous/single/spread state and one navigation API
- [x] Add a view-mode switch between continuous vertical scrolling and page-by-page flipping
- [x] Add a dual-page spread for landscape screens with correct left/right page pairing
- [x] Preserve the current page in the shared state when switching viewing modes
- [x] Advance dual-page spreads by two pages while allowing single-page correction
- [x] Support toolbar, edge-tap, swipe, and keyboard page turns
- [x] Add zoom, thumbnails, and flattened PDF export
- [ ] Add pedal input

## License

Partitura is free software licensed under the [GNU General Public License v3.0 only](LICENSE).
