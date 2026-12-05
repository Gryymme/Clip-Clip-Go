# Changelog

All notable changes to ClipClipGO are documented here.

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
