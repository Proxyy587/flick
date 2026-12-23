# The wheel
Status 2026-12-23: approved and built on macOS, all five phases. Not hand-tested on a Mac beyond the parts named in `docs/STATE.md`; Windows UNVERIFIED. The audit below records the starting point. The exact moves are in `apps/web/src/lib/actions.ts` and `system-wheel.ts`.

## Structure
At most nine slices per level, two levels deep. The hub is always Back. Typing at any level searches everything on the wheel and all Flick tools.

**Files selected.** A wheel for that kind of file: up to eight best moves, then More, which opens small groups.

| Kind | First level | More |
| --- | --- | --- |
| Image | Compress (smaller, under 100 KB, 50% size), Convert, Remove background, Crop (free, square), Annotate, Extract text, Share safely | To PDF (images, scan), Make (passport photo, app icons, beautify), Watermark, Remove metadata, Add background, Rotate |
| PDF | Sign, Compress, Edit pages (organise, extract, delete, split, crop), Convert (images, Word, text), Redact, Password (add, remove) | Fill form, Redact a word, Make searchable, Watermark, Page numbers, Summarise, Translate |
| Video (new) | Compress (smaller, under 25 MB), Trim, Crop, Rotate, Speed, GIF, Sound (mute, extract, clean up) | Burn in subtitles, Merge, Thumbnail, Transcribe |
| Audio (new) | Trim, Compress, Clean up, Normalise, Remove silence, Transcribe | Join, Ringtone, Waveform |
| Office (new) | To PDF, Summarise, Translate, Extract text | ZIP, Rename |
| Other | Rename, ZIP, ZIP with password, Unzip, Find duplicates, Inspect, Checksum | |

**Nothing selected.** The system wheel, eight slices:

| Slice | Inside |
| --- | --- |
| Windows | Left, Right, Top, Bottom, Left third, Right third, Centre, Full screen |
| Capture | Screenshot (then Annotate, Beautify or Share safely), Record screen, Record audio, Copy text on screen, Pick a colour |
| Clipboard | History, Summarise, Translate, Read aloud, Clean links, Change case, Count words, New password, Clear |
| Finder (Explorer on Windows) | Copy path, Open in Terminal, New file here, Desktop icons, Hidden files |
| Switches | Dark or light, Keep awake, Presentation, Clean screen, Displays, Eject disks, Quit all apps |
| This Mac (This PC) | Storage, Cleaner, Uninstall an app, Battery, Login items, Wi-Fi, Speed tests (network, disk), Fix a "damaged" app |
| Choose a file | the file wheel for whatever is picked |
| All tools | search |

"Fix a damaged app" is macOS only. In a browser there is no system wheel.

## Audit
Ready = a Flick tool or a preset of one. Build = missing, or only partly there.

| Group | Ready | Build |
| --- | --- | --- |
| PDF and docs (20) | 18: sign, merge, compress, redact, redact a word, fill form, organise, split, extract, delete, crop, searchable, add password, remove password, watermark, numbers, to images, Word to PDF (text only) | PDF to Word; Excel to PDF (PowerPoint exists, text only) |
| Video (14) | 9: compress, trim, crop, rotate, speed, mute, GIF, extract audio, thumbnail | under 25 MB, burn in subtitles, merge, clean up sound, record screen in the desktop app (the web recorder cannot run there) |
| Images (14) | 12 | scan to PDF, pick a colour from the screen |
| Text and speech (12) | 6: extract text, summarise copied, word counter, change case, clean links, password | transcribe, summarise document, translate document, translate copied, copy text on screen, read aloud |
| Windows and Finder (13) | 0 | all, native |
| Audio (9) | 5: trim, normalise, remove silence, join, waveform | clean up, record, compress, ringtone |
| Capture (8) | 0 | all; annotate and share safely are web UI, the rest native |
| Files (7) | 6 | ZIP with password |
| Mac (16) | 0 (the Wi-Fi QR maker exists, reading the saved network does not) | all, native |
| **Total (113)** | **56** | **57** (record screen, record audio and copy text appear twice) |

## Limits known up front
- Summaries pick out key sentences (the existing on-device summariser). They are not AI-written.
- Do Not Disturb has no public API on macOS, so Presentation is keep awake plus hidden desktop icons.
- Brightness has no public API either, so Displays covers resolution and arrangement.
- Reading the saved Wi-Fi password shows macOS's own password prompt.
- Windows code can be compiled in CI only; its behaviour stays UNVERIFIED until someone runs it.

## Privacy and dependencies
No new model downloads or services. Transcribe and translate use what the OS provides on the device; where an OS has nothing suitable the slice is hidden. The network speed test uses macOS `networkQuality`, which contacts Apple's servers, and says so before it runs.

## Phases
1. Wheel structure: kinds, More, system wheel, Back, search, Settings, new looks, the 56 ready tools.
2. Windows, Finder, Switches.
3. Capture and Clipboard (history is opt-in and local, skips concealed entries).
4. Missing file tools: media, scan, annotate, PDF to Word, ZIP with password, transcribe, translate.
5. This Mac. Cleaner and Uninstall list what they found, ask first, and move to the Trash.
