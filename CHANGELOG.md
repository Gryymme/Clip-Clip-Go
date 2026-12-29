# Changelog

All notable changes to ClipClipGO are documented here.

## [2.2.1] - 2026-12-30

### Added

- Added support for sending videos from REVice Editor directly to File Converter in ClipClipGO, where the video was loaded and ready for conversion.

## [2.2.0] - 2026-12-11

Compared with the final repackaged Windows x64 2.1.0 installer and release-era source at `c2b3bbf`. The repack's complete build-source snapshot was unavailable.

### Added

- Split one PDF into individual pages or ordered page ranges. **Page ranges** is the default and accepts single pages, hyphens, and en dashes. The page count, inline validation, and a help dialog explain what each entry produces. The range field sits beside the mode on wider layouts and stacks below it on narrow windows.
- Run each split as one cancellable Queue job and record its result in History when enabled. The Split PDF page also shows the result with History saving off. The shared Save dialog handles one output. Multiple outputs are validated and published together in a new source-named subfolder, with a PDF count and an **Open folder** action. Page content, size, and orientation are retained without rasterizing. Existing files are protected.
- Show split progress as PDFs are prepared. The Queue and History removal dialog lists the individual outputs for a multi-file split.
- Open ICO files in File Converter through **Choose file** or drag-and-drop. ICO inputs use the existing image output formats and retain transparency in formats that support it. For multi-image icons, the decoder prefers higher color depth, then larger pixel area. Image-to-ICO conversion remains available.

### Changed

- Use **Online Video Downloader**, **File Converter**, and **Sign or Edit PDF** as main page headings. Sidebar labels, job categories, and the separate Sign PDF editor title retain their existing names.
- Update the Downloader description to “Paste a page link to download a video, or send a detected video from the ClipClipGO extension.” The Media Link card now says “Inspect a page or direct link to detect video.”
- Stack the Media Link card’s thumbnail, text, and actions in very narrow layouts.
- Place main-page descriptions 1 CSS pixel inside the heading edge. Align dropdown labels and nearby form copy, with a 2 CSS pixel optical offset on dropdown controls and the Split PDF range field. Align the Split modes help text with its dialog heading.
- Add a subtle theme-aware hover tint to interactive Queue and History cards and saved signature cards. Existing focus indicators and reduced-motion settings apply.
- Refresh the Windows setup’s bundled Microsoft WebView2 installer to file version 1.3.327.23. Provisioning remains available offline.

### Fixed

- Scope the Split PDF probe, destination-folder picker, and job submission commands to the local main window. File selection and drops can reach PDF validation and show the page count and settings.
- Prevent a focus handoff from dismissing and retriggering the Sign PDF Brush menu in one click. The menu still closes on outside presses, confirmed focus departure, Escape, or selection.

## [2.1.0] - 2026-12-09

Compared with the December 7 Windows x64 2.0.0 candidate and the nearest release-era Git commit, `8b876ab`. The 2.0.0 folder includes the installer and payload verification. Its exact source snapshot was unavailable.

### Added

- Convert supported images to ICO with transparency. Larger images fit within 256 × 256 pixels while keeping their proportions.
- Track running jobs on each tool page with progress, an ETA when available, cancellation, and access to the chosen output folder. The same area shows the latest result, including when History saving is off. Successful jobs can be repeated with the same inputs and settings.
- Open the shared file removal dialog from finished Queue jobs. Remove only the list entry or send the verified output to the Windows Recycle Bin, including with History saving off.

### Changed

- Keep retrieved media, output settings, and Download together in the originating Media Link or Browser Companion panel. Cancel media inspection separately from a running download.
- Group conversion and PDF settings with the selected files. Images to PDF and Merge PDF use scrollable, reorderable file lists. Their Queue and History cards display the output filename when available.

### Fixed

- Handle conflicting language tags on a verified single-track YouTube download without switching tracks or assigning an unconfirmed language. Confirmed wrong-track output remains blocked.
- Return focus to the main window after **Save and close** stages a Sign PDF draft.

## [2.0.0] - 2026-12-07

Compared with the source and payload of the December 2 replacement 1.1.0 installer.

### Added

- Sign PDF opens a separate Windows editor with page navigation, zoom, and lazy PDF previews. Add and move text with Arial formatting, color, and character and line spacing.
- Draw with Pen, Marker, or translucent Highlighter. The Highlighter can lock to a detected text line or limit marks to detected text. Erase entire annotations and undo or redo drawing and eraser gestures.
- Draw or import visual signatures, remove solid paper backgrounds, and move, resize, rotate, recolor, or adjust the weight of placed signatures. Save, rename, and delete reusable signatures in an encrypted per-user Windows library.
- Stage PDF edits in memory, reopen them from Sign PDF, and export through Queue and History. Exports preserve the original page content and protect existing files from overwrite. Visual signatures do not provide certificate-based signing, and edits can invalidate existing digital signatures.

### Changed

- Give Remove buttons on file-selection cards a neutral outline while retaining destructive hover feedback.
- Show generic PDF artwork for Sign PDF output in Queue and History so signatures are kept out of thumbnail caches.
- Refresh the Microsoft WebView2 installer included for offline setup.
- Keep the bundled browser companion at 0.5.6. Its extension and Native Messaging host source are unchanged from the 1.1.0 replacement.

### Fixed

- Wait for the splash to paint before loading the main application, and start History, bridge, and native appearance work after the shell mounts. Retire timed-out startup attempts and isolate Retry in a fresh document. Keep the two-second minimum splash and fade.
- Make the Vite development server prepare the main entry before serving the startup document.

## [1.1.0] - 2026-12-02

### Added

- Collapsible History and Queue cards with keyboard-accessible details and nested disclosures.
- Technical diagnostics in saved download jobs, retaining only a bounded, versioned execution summary.
- Read-only, in-memory startup diagnostics identifying import, render, window-show and readiness failures without retaining sensitive error text.

### Changed

- Use the three-chevron logo inside a #181818 rounded square for Windows executable, window/taskbar, shortcut, installed-app and installer icons; preserve internal splash, sidebar and extension logos.
- Share the History/Queue summary layout, with fixed-size thumbnails, actual status and applicable actions. Active Queue progress and cancellation remain visible when collapsed.
- Apply a subtle hover lift to expandable cards and a shared 4px upward thumbnail alignment, without moving thumbnails when details expand.
- Simplify the four-step browser-companion guide, with inline extension ID and Connect controls, local copy feedback and a distinct connection-status panel.
- Open the same browser-companion setup dialog directly from Downloader without losing configured media or form state.
- Use the supplied installer terms verbatim, including the MIT license and explicit public-distribution hold.

### Fixed

- Keep desktop popup/dialog surfaces opaque across themes and dim their surroundings without CSS blur, including during opening and closing.
- Share guarded backdrop dismissal with the close button; preserve Escape, focus restoration and safeguards during critical operations.
- Default History and Queue cards to collapsed when opening their pages; preserve expansion during live Queue progress updates.
- Preserve ordinary media titles and filenames instead of redacting entire titles for punctuation or common words. Recover older redacted titles from known output filenames when available.
- Keep nested actions, text selection and Source/Technical diagnostics disclosures independent of outer-card expansion.
- Display Completed in green and Failed in red using theme-aware colors; preserve accurate cancelled, waiting, running and cancelling labels.
- Disable or omit unavailable output actions while retaining Queue ordering, cancellation and History removal safeguards.
- Retain one bounded content scrollport across navigation, reset page offsets and suppress local elastic overscroll to address stale heading layers. Preserve the 10px/720ms slide, faster 420ms fade and stationary sidebar.

### Security

- Continue redacting sensitive URLs, credentials and header values while preserving unrelated readable title text.
- Persist no raw engine logs, request headers or browser context to populate History diagnostics.

This is a replacement 1.1.0 build, not a version increment. Public distribution
remains on hold; see the accompanying release notes and compliance materials.
