# Partitura vs. forScore: feature gaps

**Start with tappable repeat links.** A bookmark takes you to the right page. A repeat link also shows you exactly which measure to resume from, without opening a menu during a performance.

This comparison uses the [Partitura 0.9.12 README](https://github.com/Jovlang/Partitura/blob/0.9.12/README.md) and the [forScore manual](https://forscore.co/documentation/). **Missing** means Partitura does not document the feature. **Partial** means users can already accomplish part of the task. The suggested priorities reflect the needs of choral rehearsals and live performances.

## First: navigation during performances

| Priority | Feature | Status and remaining work |
|---|---|---|
| 1 | [Repeat links](https://forscore.co/documentation/links-buttons/) | **Partial.** Let users place a tappable link at a repeat sign and a target at the destination measure. Briefly highlight the target after the jump. |
| 2 | [Page-range bookmarks](https://forscore.co/documentation/bookmarks/) | **Partial.** Save both the first and last pages so a movement in a large PDF can be opened and used as a standalone piece. |
| 3 | [Setlists](https://forscore.co/documentation/setlists/) | **Partial.** An Obsidian note can already specify the program order. On the last page of a movement, “Next page” should open the next item without returning to the note. |
| 4 | [Half-page turns](https://forscore.co/features-of-the-year-2017/) | **Missing.** Show the top of the next page while keeping the final system of the current page visible. Complete the turn on the next tap. |
| 5 | [Pedal and MIDI controls](https://forscore.co/) | **Partial.** Standard page-turn keys already work. Test a pedal that sends keystrokes on iPad before building a dedicated integration. Configurable actions and direct MIDI control are still missing. |

**Practical test for priorities 1–3:** From a concert note, open a movement in the middle of a PDF collection. Follow a repeat link back to the correct measure. Then turn from the last page of the movement to the next piece in a different PDF without leaving full screen.

## Next: practice and score preparation

| Feature | Status and remaining work |
|---|---|
| [Audio-synced page turns](https://forscore.co/documentation/audio/) | **Partial.** Audio markers move the playback position, not the score. Record page turns during playback and replay them automatically for each track. |
| [Pitch adjustment](https://forscore.co/documentation/audio/) | **Partial.** Users can already change playback speed. Let singers transpose the audio track without changing the tempo. |
| [Metronome](https://forscore.co/features-of-the-year-2017/) | **Missing.** Save tempo and time signature per piece or movement and start the click from the reader. |
| [Musical stamps and selection tools](https://forscore.co/features-of-the-year-2017/) | **Partial.** Supplement freehand drawing and text with reusable musical symbols. Let users select, move, and copy several strokes together. |
| [Cropping and deskewing](https://forscore.co/features-of-the-year-2017/) | **Partial.** The importer displays some page adjustments. Let users trim margins and straighten scans directly in Partitura, and preserve those changes on export. |
| [Page rearrangement](https://forscore.co/) | **Missing.** Move, omit, or repeat pages in a performance copy without changing the original. This lets singers follow predetermined cuts simply by turning forward. |

## Lower priorities

- **[Synchronized page turns](https://forscore.co/) — Missing.** Let one device control page turns across multiple screens during ensemble rehearsals.
- **[Practice statistics](https://forscore.co/features-of-the-year-2017/) — Partial.** Users can keep practice notes manually in Obsidian. Automatic time tracking, goals, and reports are missing.
- **[Setlist sharing](https://forscore.co/documentation/setlists/) — Missing.** Package the program order and scores for recipients who do not share the vault.

## Outside the gap list

- **A/B looping is available in 0.9.12.** Each track retains its loop points until the score closes. Saving them across sessions would be a separate enhancement.
- **Two-page spreads with adjustable page pairing, named page bookmarks, and PDF export with native Partitura annotations** are already available.
- **Migration from forScore** is a separate task. PDF export omits imported layers and page adjustments. Archived setlists and audio links are preserved but not activated in the reader. See [Import a forScore archive](README.md#import-a-forscore-archive-experimental-desktop).
