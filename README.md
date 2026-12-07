# Clip-Clip-Go

**ClipClipGO** is a Windows desktop app for single-link media downloads and local file conversion. A session Queue runs output jobs one at a time; optional History records finished attempts on this computer.

**Dark mode**

<img src="demo-images/clipclipgo-darkmode.png" alt="ClipClipGO in dark acrylic mode, showing History filters and the floating sidebar" width="100%" />

**Light mode**

<img src="demo-images/clipclipgo-lightmode.png" alt="ClipClipGO in light acrylic mode, showing History filters and the floating sidebar" width="100%" />

The desktop opens on **History** in a borderless, resizable window with app-owned Minimize/Close controls, a floating sidebar and independently scrolling content. Close retains queued/active-job confirmation and cleanup. Browser-companion arrivals still open Downloader. Settings offers **System Default**, **Light**, **Dark**, **Light (Opaque)** and **Dark (Opaque)**, persisted locally. Light/Dark use the native backdrop when available; Opaque choices retain solid surfaces; System Default follows Windows with matching Acrylic and the same solid fallback. Existing preferences keep their original appearance.

Glass uses the native [Windows DWM Desktop Acrylic backdrop](https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/ne-dwmapi-dwm_systembackdrop_type) on Windows 11 22H2 (22621)+. Older Windows, disabled transparency, high contrast, battery saver or effect failures use solid light/dark; no OS settings are changed. Windows can reduce backdrop effects and controls the outer corners, faint native border and shadow. Native appearance and installed-app behavior require manual verification; see the [desktop shell checklist](docs/desktop-shell-verification.md).

Desktop typography uses the locally bundled Montserrat variable font (copied with its [OFL license](public/fonts/montserrat/OFL.txt) from the existing extension assets) as the chosen family. In `src/styles.css`, change the first family in `--font-sans` from `"Montserrat"` to `"Plus Jakarta Sans"` to restore Jakarta in one line. Both choices work offline. The desktop also retains official [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) by Tokotype (normal 400/600/700 only), licensed under the [SIL OFL](public/fonts/plus-jakarta-sans/OFL.txt), for offline use. The browser extension retains its existing Montserrat styling and assets.

## Downloader

Paste a media-page or direct HTTP(S) media URL, choose **Inspect link**, then select the source quality and output settings. Choose **Download** (or **Add to queue**) to open the native Save dialog for both location and filename. The suggested name comes from the title; the selected output format determines the extension, including when another extension is typed. Cancelling the dialog preserves the current setup. Existing files are never overwritten.

![Inspected YouTube video with thumbnail, Video output and source-quality selection](demo-images/downloader-page-media-link-populated.png)

| Output | Options |
| --- | --- |
| Video | MP4, MKV, WebM; compatible available H.264, HEVC, VP9 and AV1 encoders |
| Resolution / frame rate | Original or applicable smaller resolutions through 2160p; original or 24/25/30/50/60 fps |
| Quality | Preserve compatible streams, quality presets, or a separate custom target-bitrate mode |
| Audio | Keep/remove video audio; MP3, M4A, WAV, FLAC, OGG or Opus audio output |
| Advanced audio | Compatible codec, bitrate, sample rate and channel settings; bitrate hidden for lossless/PCM |

Separate video/audio streams are merged. Compatible streams are copied/remuxed; only streams requiring changes are re-encoded. Missing source details remain unknown and downloaded streams are checked before publication. There is no resolution upscaling or frame interpolation; increasing frame rate duplicates frames, and higher bitrate/lossless output cannot recover missing detail. Source sizes may be estimates.

Video downloads automatically prefer a supported container that can copy/remux the inspected, selected streams. Choosing a video container explicitly keeps that choice across source/audio changes. This does not identify the original uploaded file container; incompatible choices still show the required conversion.

For items with multiple audio tracks, **Audio track** selects the language/named track separately from encoding quality, for both pasted links and browser handoffs. Explicit selection wins; otherwise supported original-audio metadata is preferred, then the source/extractor default. Unknown original status is labeled honestly; English is never a universal preference. Track selection survives output/quality changes and Queue submission. Refreshed sources must still match the selected track or the job asks for reinspection. The current companion cannot reliably identify the player's active audio track, so it uses this same original/source-default policy and does not promise “same as browser.”

Inspection is cancellable and time-limited. Downloads report measured stages/progress, support cancellation across navigation, stage work in owned temporary directories, and validate output with FFprobe before protected publication. The queued job retains its selected source, settings, name and destination.

Site support depends on yt-dlp and source availability. Playlists, live streams, login/cookie importing, DRM/access-control bypass and automatic engine updates are unsupported. Some sites require credentials or expire URLs; detection does not guarantee downloading. See [Downloader implementation and verification limits](docs/downloader.md).

### Chrome browser companion

The optional companion sends discovered media or a supported media page to Downloader. Direct files/manifests are inspected as resources; extractor-backed page candidates remain distinguished from confirmed media. Sending does not start a download: review the source/output settings and confirm in ClipClipGO.

![Browser companion page received in dark-mode Downloader, with connection status and inspected video source](demo-images/downloader-page-broswer-companion-populated.png)

| Ready to connect | Media page found |
| --- | --- |
| <img src="demo-images/extension-popup-window-empty.png" alt="Light-theme companion popup with Connect and no detected media" width="360" /> | <img src="demo-images/extension-popup-window-populated.png" alt="Dark-theme companion popup with a selected page available for desktop inspection" width="360" /> |

Set up through **Settings → Extension Installation Guide** or Downloader's **Browser companion setup**:

1. Open `chrome://extensions/` and enable **Developer mode**.
2. Choose **Load unpacked** and select the app's `extension` folder. The guide provides **Open extension folder** and **Copy folder path**, resolving the actual installation location or an identified development fallback.
3. Paste the ID displayed by Chrome into ClipClipGO and choose **Connect / Finish setup**. Open the extension popup and click **Connect**. A real handshake confirms connection; a saved ID does not.

No PowerShell registration is needed. No official store listing is currently configured. Production store installation, if distributed later, would not require Developer mode.

Use **Allow** to grant site access explicitly. Detection runs across permitted tabs/navigation until access is revoked; candidates remain temporary and expire independently. Settings provides actual grant review/revocation, additional origin access, diagnostics, clear-data and an extension-only theme preference. Page discovery can identify resource URLs without granting their CDN access; observing CDN requests or loading restricted thumbnails may need a separate explicit grant. Static thumbnails use associated posters, readable bounded video-frame snapshots, then an icon.

No browser cookies, Authorization headers, passwords, response bodies or browsing history are collected. Media URLs/context remain session-scoped. Remove the extension through Chrome's Extensions page; bridge resources remain app-owned and can be removed through ClipClipGO maintenance. Removing the extension does not delete downloads or desktop History. See [setup, permissions and removal](docs/browser-companion.md).

## Converter

Choose/drop one file, select an output, then choose its destination and filename in the native Save dialog.

![Selected MKV video configured for GIF output at a 480-pixel maximum edge and 10 fps](demo-images/converter-page-file-populated.png)

| Input | Outputs |
| --- | --- |
| MP4, MKV, WebM, MOV | MP4, MKV, WebM, GIF; extract MP3, WAV, FLAC, M4A audio |
| MP3, WAV, FLAC, M4A | MP3, WAV, FLAC, M4A |
| JPG/JPEG, PNG, WebP, BMP, TIF/TIFF, HEIC | JPG, PNG, WebP, BMP, TIFF |
| TXT, Markdown, HTML | TXT, Markdown, HTML, PDF |
| PDF | TXT, Markdown, HTML, PNG, JPG |

Audio extraction requires an audio stream. GIF has no audio and can become large for long/high-resolution clips. Still-image conversion applies orientation and preserves oriented dimensions; JPEG flattens transparency onto white. Metadata/ICC preservation and color management are not provided. Animated/multipage still-image inputs are rejected. HEIC is input-only: primary 8-bit SDR HEVC still images are supported; HDR/wide-gamut, ICC, alpha/gain maps and sequences are unsupported. See [HEIC scope and notices](third-party/heic/NOTICE.md).

Document conversion excludes Microsoft Office/OpenDocument formats. HTML is inert: no JavaScript execution or remote-resource fetching. Generated PDFs reflow supported content with an embedded Noto Sans font; they do not reproduce HTML/CSS page designs. Generation supports tested Latin/diacritics, Greek and Cyrillic; unsupported glyphs fail explicitly.

PDF text output is **reconstructed content**: original styling, exact tables and perfect reading order are not preserved. OCR and password-protected PDFs are unsupported. PDF-to-image output uses 150 DPI and an optional page range; enter a **new output folder name** in the Save dialog for ordered page files. See [text/PDF formats, safety limits and font coverage](docs/text-pdf.md).

## Images to PDF

Add 1–100 still images, reorder them, and choose A4, Letter, Legal, Custom or Image sized. Image sized is the default and uses oriented pixels at 150 DPI without margins. Fixed/custom pages fit inside half-inch margins; Custom supports inches, centimeters or pixels with DPI. Changing units/DPI preserves physical dimensions. Each custom side must exceed 1 inch (2.54 cm) and be at most 200 inches (508 cm); DPI must be 1–2400.

![Six image pages with thumbnail previews, reordering controls and Image sized PDF output](demo-images/imagestopdf-page-populated.png)

Images are flattened onto white and embedded as JPEG quality 90; output is not claimed lossless. Limits include 100 million combined decoded pixels, with per-image limits of 16 million pixels, 16,384 pixels per side and 128 MiB input/decoded data.

## Merge PDF

Add 2–100 PDFs, arrange their order and save a new document. Complete pages are imported without rasterizing or reconstructing text; page dimensions/rotation are retained. Limits are 128 MiB combined input, 128 MiB output and 500 combined pages.

![Three PDF inputs totaling 26 pages, with reordering controls and page-preservation information](demo-images/mergepdf-page-populated.png)

Encrypted or invalid files block merging rather than being skipped. Complex/internal links, forms, bookmarks, attachments, layers, accessibility tags and metadata are not guaranteed to survive. Digital signatures must not be treated as valid after merging. Review important documents in a PDF viewer; merging is not an active-content sanitizer.

## Sign PDF

Upload or drop one PDF, then select **Sign PDF** to open a separate Windows editor. **Add Text** places editable, movable multiline textboxes. Click empty page space once to deselect a textbox, then click again to place another. The toolbar includes color, bold, italic, size, character spacing and line spacing. At 100% zoom, the default 16 CSS px maps to 12 PDF points. Use the grip to the left of a selected textbox to move it. When the grip has keyboard focus, arrow keys move it by one point and Shift+arrow moves it by ten.

**Draw** adds vector ink directly to the PDF. Marker and Pen have a color wheel, brightness gradient and live thickness preview. Pen connects the input samples directly, while Marker smooths them. Highlighter offers ten neon colors at 32% opacity. Each gesture locks to the first detected text line it reaches. Turn on **Text only highlight** to leave blank areas and image-only pages unmarked. With it off, gestures that reach no text line draw boxy freehand highlights. Undo and redo work per stroke with the toolbar or Ctrl+Z and Ctrl+Shift+Z. Textboxes keep normal text undo. Drawings stage and reopen with the editor draft.

**Add Signature** opens **Saved**, **Draw** and **Upload image** tabs for visual signatures. Draw in black, blue, green or red and use Undo, Redo or Clear. Upload accepts one still PNG, JPEG, WebP, BMP or TIFF up to 8 MiB, 1 million pixels and 2,048 pixels per side. The editor corrects orientation, removes solid paper backgrounds locally and previews the result on a transparency grid. Use **Learn more** beside Background removal to compare the presets. Try **Keep faint ink** for low contrast or choose a closer crop on evenly lit, solid paper. Textured paper, shadows and photos can produce poor results. **Create** saves a reusable signature and lets you place it on a page. Open **Saved** to select, place, or delete a library entry. Deleting an entry leaves placed copies intact. Drag the signature to move it and resize proportionally from any corner. Drag the handle below the signature or just outside a corner to rotate around the center. The bottom handle’s arrow keys rotate by 15°. The editor and export clip ink at page edges. The signature Draw tab previews weight changes before the first stroke. The placed-signature toolbox shows signed weight steps and a reset that restores weight to zero, rotation to its starting orientation, and the default ink. Adjust an upload’s color and weight before creating it or after placement. Undo and Redo restore preview adjustments before creation, and Replace image keeps the current preview if cancelled. Thinning keeps fine ink visible, and the library stores the selected weight alongside the original ink. Uploaded ink starts black. Its color controls include black, blue, red, green, white, and **Original color**. Drafts support up to eight signatures. Drawn ink exports as vector paths. Uploaded ink exports as a transparent image at its extracted resolution, so large enlargements may look soft.

Visual placement does not provide certificate-based signing or identity verification. The library holds up to 24 records in per-user app data, encrypted with Windows user-scoped DPAPI. The app derives previews in memory and keeps unreadable encrypted records. Deletion removes the library file; OS backups or other copies may remain. DPAPI protects data at rest. A compromised user account or process can access decrypted signatures, and a signature embedded in an ordinary exported PDF can be extracted. Drafts and upload previews remain in session memory. Sign PDF History uses a generic document icon.

**Save and close** stages the draft in session memory. Back on Sign PDF, **Edit PDF** restores the draft and **Save PDF** chooses a destination and exports through Queue. History records the export attempt when enabled. Saving a copy preserves the original vector/text content and protects existing files. A cancelled or failed export keeps the draft. Removal, replacement, or successful export releases it. A draft or queued export keeps the source open read-only. Export temporarily stages the output beside the chosen destination for validation and collision-safe publication.

The close prompt offers **Save and close** and **Do not save**. x, Escape and clicking the backdrop return to editing. **Do not save** discards this editor session's changes and keeps any previously staged draft. Close the editor before closing ClipClipGO. ClipClipGO warns about a staged draft before exit. Drafts are session-only and are lost if the process is terminated.

The editor accepts unencrypted PDFs up to 128 MiB and 500 pages. Copies have a 128 MiB limit. Sign PDF uses installed Windows Arial Regular, Bold, Italic and Bold Italic. Each used face is embedded in the exported PDF when its font flags permit editable outline embedding. Missing or restricted faces produce an explicit error. Unsupported glyphs, combining sequences and complex scripts produce a staging error. Editing may invalidate existing digital signatures. PDF actions and remote resources are inactive in the preview, and interactive form appearances may be absent. The exported copy may still contain active PDF features from the original.

## Queue and History

Queue captures each submitted configuration, processes one job at a time and supports cancellation/removal. Waiting and finished session entries are not restored after restart; there is no automatic retry or pause/resume. Normal cancellation/exit cleans owned temporary work; crashes can leave staging directories. Protected Downloader publication requires a filesystem supporting hard links and fails explicitly otherwise.

![Queue with one Downloader job converting selected streams and a second download waiting](demo-images/queue-page-populated.png)

History stores the newest 500 finished attempts locally, with search, task/status filters and output actions. **Save job history** in Settings switches future recording on/off. Switching it off preserves existing History and does not affect Queue. **Remove** opens the Delete File dialog: **Remove from the list** removes only the record; **Delete file** recycles its verified outputs and removes the record on success. Closing the dialog changes nothing. Clear history never deletes outputs. Full media URLs and credentials are excluded, but filenames/paths can still be sensitive.

![Completed downloads in History with thumbnails, search and task/status filters, and output actions](demo-images/history-page-populated.png)

Older records without a publication manifest support record-only removal. Shared/replaced/reparse targets and session inputs are protected. Recycling errors retain the record; earlier files in a multi-output attempt may already be recycled, and retries skip missing files. There is no permanent-deletion fallback; recovery is through Windows Recycle Bin where available.

History stores explicit thumbnail references (representative output path, size and modification time) and independent PNGs under the per-user app-data directory `history-thumbnails-v1`. Limits: 320×240 pixels, 256 KiB per PNG, 500 referenced images / under 128 MiB including metadata. A serialized background worker recovers previews from existing valid copies or completed local image/video outputs; it never needs the original website or downloads artwork again. Valid legacy copies migrate where possible. Startup reconciliation resumes interrupted generation, invalidates confirmed missing/changed outputs, and safely removes app-owned orphans. Temporary access errors or offline storage preserve cached thumbnails. Queue clearing preserves History previews; removing/clearing History or successfully deleting its outputs releases unneeded cache files. Multi-output records can use another available published output after partial deletion. Missing/unsupported local media and previously lost images cannot always be recovered.

## Bundled components and development

Users install no conversion tools, choose no engine folders and receive no first-launch engine downloads. Bundled engines are **FFmpeg/FFprobe 9.0.2 essentials**, **yt-dlp 2026.10.26** (with embedded EJS scripts), **Deno 2.9.8**, and application-local **PDFium** with V8/XFA disabled. Conventional image/text libraries are compiled into the app. Missing/damaged assets produce a repair message; there is no PATH/system-tool fallback.

The local Tauri 2 CLI, React, TypeScript, Vite and plain CSS foundation requires Windows x64, Node/npm, Rust MSVC, C++ build tools/Windows SDK and WebView2. npm/Cargo lockfiles are retained. On a fresh checkout use `npm ci`.

Desktop launch (native dialogs/conversion):

```sh
npm run tauri dev
```

Frontend preview only (no native dialogs/conversion):

```sh
npm run dev
```

Desktop development/build hooks run `engines:prepare`, `downloader:prepare`, `pdf:prepare` and `companion:build` before the frontend. Pinned URLs, SHA-256 hashes, versions and build flags are in `scripts/ffmpeg-manifest.json`, `scripts/downloader-manifest.json` and `scripts/pdf-manifest.json`. Verified project-local caches are reused; downloads/extraction happen only during developer setup/build. No global installation or PATH changes occur. `npm run pdf:prepare` can be run separately; `npm run pdf:verify-resources` checks the compiled debug payload. Preserve tracked manifests, preparation scripts and notices.

Build a Windows debug application without an installer:

```sh
npm run tauri -- build --debug --no-bundle
```

The executable is `src-tauri/target/debug/clip-clip-go.exe`. Retain its accompanying `ffmpeg.exe`, `ffprobe.exe`, `yt-dlp.exe`, `deno.exe`, `pdf/`, `notices/`, native host and `extension/` resources. Copying the executable alone is insufficient; no portable ZIP is provided. Building does not verify installation or native dialogs.

Notices are in `third-party/ffmpeg`, `third-party/downloader`, `third-party/text`, `third-party/pdf` and `third-party/heic`, packaged under `notices/`. Bundled Montserrat (desktop and extension), retained Plus Jakarta Sans (desktop) and Noto Sans (PDF) fonts retain their OFL licenses, alongside engine/dependency notices. The application license is unchanged. **FFmpeg public redistribution and complete-corresponding-source obligations remain open** as documented in [its notice](third-party/ffmpeg/NOTICE.md); attribution alone is insufficient. No patent clearance is claimed.

## Verification

Use `npm run typecheck`, `npm run build` and focused tests appropriate to the change; `npm test` runs the frontend suite. Rust checks use `cargo check --manifest-path src-tauri/Cargo.toml` and targeted `cargo test` filters. `npm run engines:verify`, `npm run downloader:verify` and `npm run pdf:verify-resources` check prepared resources. This checkout's cached Rust checks use PowerShell `$env:CARGO_HOME="$PWD/.cargo-cache"` and `$env:CARGO_NET_OFFLINE="true"`.

Local fixtures/SSR tests do not prove public-site compatibility, rendered desktop appearance or native-dialog behavior. Browser permissions/playback, native selection/save dialogs and installed-app behavior require manual testing. Native drag/drop uses Tauri webview events and actual OS paths; detach developer tools when manually checking drop coordinates.

See [Windows build readiness and release blockers](docs/packaging.md#windows-readiness-audit--2026-11-29) for the current audit, dependency findings, installer lifecycle limits and the commands reserved for a later build. Static package/command-permission checks run with `npm test`; `scripts/verify-installer.ps1` now validates all configured sidecars and resource trees by installed path, including repeated notice filenames, when a future MSI is available.

## License and local Windows installer

Original first-party code is MIT licensed under [LICENSE](LICENSE); the name,
logo and GRYYMME branding are reserved under [BRANDING.md](BRANDING.md).
Third-party components keep their own licenses. Installer terms are in
[TERMS.txt](TERMS.txt). Existing third-party rights are not restricted.

Build the unsigned x64 current-user NSIS setup with
`pwsh -File scripts/build-windows-installer.ps1`. It embeds Microsoft's official
offline WebView2 installer and the project-local engines/resources. No developer
tools are required on the destination machine. Building requires the existing
Windows toolchain and packaging-tool downloads. Never run the setup as part of
verification; inspect it and test installation manually in a clean environment.

Public redistribution remains blocked until exact FFmpeg and yt-dlp/PyInstaller
corresponding-source/build materials and the remaining dependency-notice review
are completed. An installer file is not evidence of license/patent clearance.

### 0.1.1 candidate layout and startup

Supporting engines and the installed host are grouped under `runtime/`; `pdf/`
and `extension/` retain their resource folders. NSIS's own maintenance uninstaller
remains at the application root for its standard upgrade lifecycle. Only the
desktop shortcut gets the gray-square icon; other branding is unchanged.
The splash stays fully visible for at least two seconds after a conservative
visible-paint boundary and until shell readiness, followed by the existing
240 ms fade (immediate after the minimum for reduced motion). Initialization
continues concurrently. This is a personal portfolio demonstration intended for
GitHub; that purpose is not an exemption from dependency/source obligations.
See the new candidate's compliance status before uploading binaries.

App 0.1.4 removes redundant running-job summaries from feature status cards while
retaining stages, progress, cancellation and errors. Installed-release startup
automatically repairs eligible recognizable orphaned bridges (or older hosts for
the same desktop path) in background, preserving the registered ID, exact origin
and legacy files. Valid current bridges are unchanged. Live other/development,
foreign or uncertain registrations need explicit setup/diagnostics; no extension
is installed automatically. Debug builds do not perform this migration. See
[bridge recovery](docs/browser-companion.md#desktop-bridge-recovery-app-014).
End users need only setup `.exe`; retain the installed resources. Public source/
notice obligations remain separate and unresolved as documented above.

Version 1.1.0 uses the #181818 square Windows shell icon while preserving internal marks. History opens collapsed; desktop dialogs are opaque and share guarded backdrop dismissal. The four-step companion guide opens directly from Downloader, with inline Connect and local copy feedback. Page navigation retains one bounded scrollport. Installer terms are the owner-supplied TERMS.txt; the public-distribution hold remains.
