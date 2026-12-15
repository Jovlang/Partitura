# Partitura vs. forScore: feature gaps and architectural advantages

**Implemented in 0.9.13–0.9.14:** [Non-destructive page editing](README.md#edit-pages), including quarter-turn rotation of individual pages or the entire document.

This is a two-way comparison, not a roadmap to reproduce forScore. It uses the current [Partitura README](README.md) (0.9.14 at the time of this review) and the [forScore manual](https://forscore.co/documentation/), reviewed 2026-12-15. In the forward gap list, **Missing** means Partitura documents no native support for the feature; **Partial** means Partitura itself supports part of the workflow. Obsidian workarounds do not count as native support. Priorities reflect the needs of choral rehearsals and live performances. Obsidian and optional community plugins are identified separately from native Partitura functionality.

## Reverse gaps: advantages of Partitura and its ecosystem

| Capability | Partitura / Obsidian | forScore |
|---|---|---|
| Library-wide PDF full-text search | Obsidian with optional [Omnisearch](https://community.obsidian.md/plugins/omnisearch) and [Text Extractor](https://github.com/scambier/obsidian-text-extractor) can index PDF contents across the vault, not just filenames or metadata. Test indexing on desktop first; mobile support depends on the plugins and configuration. Image-only scans need OCR. | [Search](https://forscore.co/documentation/search/) covers library metadata, page notes and text annotations, but [PDF-content search](https://forscore.co/10-3-search-pdf-text/) is limited to the currently open PDF. |
| Reversible structural page editing | Quarter-turn rotation and page removal are sidecar edits; removed pages can be restored. The original PDF and original page identities remain intact. Crop and deskew are also non-destructive. | [Rearrange](https://forscore.co/documentation/rearrange/) saves structural changes as a new or replacement PDF. [Crop and deskew](https://forscore.co/documentation/crop/) leave the PDF intact, but forScore warns that cropping or uncropping permanently adjusts existing drawn annotations. |
| Portable score state and independent sync | Ordinary PDFs plus versioned JSON sidecars; users can choose vault-level sync and backup infrastructure, including BetterSync. Sidecar-only edits need not transfer a rewritten PDF. | [iCloud Syncing](https://forscore.co/documentation/sync/) uses [app-private iCloud storage](https://forscore.co/kb/about-icloud-syncing/). forScore supports export and backups, but its live library sync is app-specific. |
| Cross-platform score workflow | Partitura targets desktop and mobile Obsidian (Linux, Windows, macOS, iOS, iPadOS and Android). The README reports iPad testing for audio and sync, not equivalent testing on every platform. | [Apple platforms only](https://forscore.co/kb/minimum-requirements/); no native Linux or Windows reader. |
| Context-rich musical library | Markdown notes, properties, backlinks and ordinary links connect a score to works, rehearsal notes, concert programs and other documents without duplicating the score. | Rich score metadata, bookmarks, setlists and notes are available, but the documented library model is not a general-purpose linked Markdown vault. |
| Composable and extensible tooling | Partitura is GPLv3 software; it can coexist with independent search, sync, note-taking and automation plugins. The user can change those components without replacing the score reader. | A self-contained commercial reader with its own feature and integration model. |

**Observed in daily use:** The maintainer reports successful synchronization of Partitura page edits across five devices with BetterSync, whereas forScore's iCloud sync has not worked across their devices. This is an observed deployment result, not a claim that forScore lacks sync or that it fails for everyone.

**Practical reverse-gap test:** Find a phrase inside a score anywhere in the indexed vault using Omnisearch. Open the score in Partitura, rotate or remove a page, and open the same score on another synced device. Restore the page and confirm that the source PDF has not changed.

These advantages should be preserved when implementing forward gaps. A missing feature is not automatically a priority, especially when the existing vault infrastructure already provides a satisfactory workflow.

## Page editing in 0.9.13–0.9.14

Use **Edit pages** or right-click a thumbnail to rotate, crop, deskew, remove, and restore pages. Quarter turns can apply to the current page or the whole document. The reader and exported PDF reflect these edits. The original PDF and page numbers used by bookmarks and annotations stay intact. Experimental 4SB overlays are not supported by the editor. Quarter turns use sidecar v9; update all devices to 0.9.14 or later before saving them.

**Practical test:** Rotate, straighten and crop an annotated scan, remove a cover and a blank page, then reopen the score. Check that the markings still line up and a bookmark still opens the right measure. Export a PDF and verify that it matches the reader. Restore both pages and confirm the original PDF is unchanged.

## Next: navigation during performances

| Priority | Feature | Status and remaining work |
|---|---|---|
| 1 | [Repeat links](https://forscore.co/documentation/links-buttons/) | **Missing.** With Partitura as the default PDF reader, a link such as `[[Score.pdf#page=3]]` in an Obsidian note opens a page, not a measure. Let users place a tappable link at a repeat sign and a target at the destination measure. Briefly highlight the target after the jump. |
| 2 | [Page-range bookmarks](https://forscore.co/documentation/bookmarks/) | **Partial.** Save both the first and last pages so a movement in a large PDF can be opened and used as a standalone piece. |
| 3 | [Setlists](https://forscore.co/documentation/setlists/) | **Missing.** An Obsidian note can already specify the program order. On the last page of a movement, “Next page” should open the next item without returning to the note. |
| 4 | [Half-page turns](https://forscore.co/half-page-turns/) | **Missing.** Show the top of the next page while keeping the final system of the current page visible. Complete the turn on the next tap. forScore also saves a custom split position per page. |
| 5 | [Pedal and MIDI controls](https://forscore.co/documentation/page-turners/) | **Partial.** Standard page-turn keys already work. Test a pedal that sends keystrokes on iPad before building a dedicated integration. Configurable actions and direct MIDI control are still missing. |

**Practical test for navigation items 1–3:** From a concert note, open a movement in the middle of a PDF collection. Follow a repeat link back to the correct measure. Then turn from the last page of the movement to the next piece in a different PDF without leaving full screen.

## Later: practice and score preparation

| Feature | Status and remaining work |
|---|---|
| [Audio-synced page turns](https://forscore.co/documentation/audio/) | **Partial.** Audio markers move the playback position, not the score. Record page turns during playback and replay them automatically for each track. |
| [Metronome](https://forscore.co/documentation/metronome/) | **Missing.** Save tempo and time signature per piece or movement and start the click from the reader. |
| [Musical stamps and selection tools](https://forscore.co/documentation/annotation/) | **Partial.** Supplement freehand drawing and text with reusable musical symbols. Let users select, move, and copy several strokes together. |
| [Page rearrangement](https://forscore.co/documentation/rearrange/) | **Missing.** Move or repeat pages in a performance copy without changing the original. This lets singers follow predetermined cuts simply by turning forward. |

## Lower priorities

- **[Synchronized page turns](https://forscore.co/documentation/cue/) — Missing.** Let one device control page turns across multiple screens during ensemble rehearsals.
- **[Practice statistics](https://forscore.co/documentation/dashboard/) — Missing.** Users can keep practice notes manually in Obsidian. Automatic time tracking, goals, and reports are missing.
- **[Setlist sharing](https://forscore.co/documentation/setlists/) — Missing.** Package the program order and scores for recipients who do not share the vault.

## Outside the gap list

- **[Pitch adjustment](https://forscore.co/documentation/audio/) (0.9.16).** Partitura can transpose eligible practice tracks by ±12 semitones independently of tempo. Limited to mono or stereo recordings up to 10 minutes and 32 MiB; the setting resets on track changes. forScore also restricts adjustments by track type.

- **A/B looping is available in 0.9.12.** Each track retains its loop points until the score closes. Saving them across sessions would be a separate enhancement.
- **Two-page spreads with adjustable page pairing, named page bookmarks, and PDF export with native Partitura annotations** are already available.
- **Migration from forScore** is a separate task. PDF export omits imported layers and page adjustments. Archived setlists and audio links are preserved but not activated in the reader. See [Import a forScore archive](README.md#import-a-forscore-archive-experimental-desktop).
