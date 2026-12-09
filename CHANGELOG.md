# Changelog

All notable changes to ClipClipGO are documented here.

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
