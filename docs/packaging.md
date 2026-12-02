# Packaging scope

Audio/video, images and supported text/PDF conversion are included by default. Required runtime libraries, redistributable fonts and notices accompany the app; users do not install conversion tools, configure paths or download engines at first launch. Portable copies must retain the complete resource tree.

LibreOffice and optional Office installation are cancelled. Microsoft Office and OpenDocument formats are unsupported. There is no optional Office component, delivery, maintenance or uninstall requirement.

Installer packaging is separate from native debug-build verification. Retained FFmpeg corresponding-source/redistribution obligations remain documented under third-party/ffmpeg; the application license has not changed.

## Windows readiness audit — 2026-11-29

Scope: the 385 initially tracked files, first-party native/frontend/extension code, manifests and lockfiles, preparation/verification scripts, tests, asset references, provenance and notices. Dependency/build caches and existing binaries/installers were retained. No desktop/browser control, registry changes, installation, signing or publishing was performed. No distributable application executable or installer was generated; existing debug/release artifacts predate these changes and must not be treated as updated builds.

### Cleanup and fixes

- Removed three stale test expectations for navigation/help text and redundant symlink-only checks replaced by checks of all reparse-point ancestors. Updated the old checklist's stale-test note. No project assets or whole files were proven disposable and deleted; developer verification tools, historical scope decisions, demo images, fonts/licenses, fixtures, engine resources and caches remain intentionally retained.
- Native-host stdio tests now remove only their own newly generated project-local fixture directory.
- Added the thumbnail-cache command to Tauri's command manifest and explicit local capability. A regression compares every handler with its declared permission, preventing an omitted command from escaping the explicit ACL.
- Bounded thumbnail migration strings, PNG dimensions and decoder allocation before any resize. Oversized/mismatched inputs are rejected before cache writes; valid large previews still shrink to the existing disk budget.
- Bridge reads/writes and extension validation reject junctions and other reparse points in ancestors. Generated junction fixtures and a mock registry verify refusal without touching real registration.
- Required all 25 extension assets in native validation; refreshed the existing debug extension copy. Navigation now uses Chrome event timestamps so delayed handlers retain legitimate early requests after redirects. Permission/revocation and navigation fixtures pass; this is not evidence of live website support.
- Updated `url` 2.5.8 → 2.5.9, plus required `form_urlencoded` 1.2.3, for [RUSTSEC-2026-0592](https://rustsec.org/advisories/RUSTSEC-2026-0592.html). First-party HTTP(S) guards already rejected nested blob inputs; the dependency patch also covers framework usage.
- The read-only MSI verifier now indexes full installed paths and verifies every configured sidecar/resource tree, rather than rejecting repeated `NOTICE.md` basenames or checking FFmpeg alone. Pure payload fixtures cover missing/misplaced/changed host, extension, PDF and notice files. No MSI was opened or generated for this audit; actual cabinet/table validation remains pending a future build.

Verification passed: frontend production build/typecheck; 163 frontend tests (one opt-in packaged-copy test skipped in the ordinary run, then passed separately); all seven focused packaging/popup checks including exact generated-file inventory/bytes; 120 Rust tests (six explicit live-site/recycling/child-fixture tests ignored, with child fixtures exercised by their parent tests); the strengthened thumbnail regression; existing staged-host stdio checks (2); debug all-target and release-bin Cargo checks; FFmpeg/HEIC, Downloader and PDF resource/hash/notice checks, including existing packaged Downloader binaries with empty PATH. Updated host source was covered by Rust tests; stdio checks used the pre-existing staged host, which the later build must regenerate. No new manual functionality result is claimed.

### Security findings and limits

The reviewed native boundary uses local-window capabilities without general shell/filesystem permissions, native-selected input/destination authorization, typed engine arguments, no-overwrite publication and bounded protocol frames. The bridge authenticates current-user/session pipe peers and exact extension origins. Downloader Referer context is ephemeral and dropped across redirects/origins; cookies/authentication export is absent. HTML conversion is inert and resolves only bounded local image assets inside the input folder. History/cache tests cover restart, orphan reconciliation, output identities, reparse/shared/source guards and partial recycling failures with mocks. Actual Recycle Bin behavior was not exercised.

`npm audit` returned zero findings. `cargo-audit` is unavailable; an OSV exact-version lookup covered all 468 registry entries in Cargo.lock and remaining matches were checked against RustSec and the Windows dependency tree:

| Remaining advisory | Assessment |
| --- | --- |
| [chrono / RUSTSEC-2026-0543](https://rustsec.org/advisories/RUSTSEC-2026-0543.html) | Unmaintained transitive dependency of pdfium-render; upstream maintenance risk, no patched version. |
| [ttf-parser / RUSTSEC-2026-0192](https://rustsec.org/advisories/RUSTSEC-2026-0192.html) | Unmaintained; used for the hash-verified bundled Noto font, not arbitrary user fonts. Migration remains future maintenance work. |
| [cookie / RUSTSEC-2026-0594](https://rustsec.org/advisories/RUSTSEC-2026-0594.html) | Advisory explicitly excludes Windows; encrypted-cookie feature is not enabled here. |
| [glib / RUSTSEC-2024-0429](https://rustsec.org/advisories/RUSTSEC-2024-0429.html), GHSA alias; [proc-macro-error / RUSTSEC-2024-0370](https://rustsec.org/advisories/RUSTSEC-2024-0370.html) | Non-Windows GTK dependency paths, absent from this Windows target. Maintenance/unsoundness notices remain in the cross-platform lockfile. |

A pattern scan of 250 initially tracked first-party text/configuration files found six credential-URL matches, all deliberate rejection/redaction fixtures; no actual secret was identified. Values were not logged. This is not a full Git-history/entropy scan.

Bundled versions/hashes/provenance are verified, not upgraded speculatively. **Engine security review remains open before release:** upstream [FFmpeg 9.0.3 changes](https://raw.githubusercontent.com/FFmpeg/FFmpeg/n9.0.3/Changelog) include decoder/scaler memory-safety corrections after the pinned 9.0.2 build. These overlap processing areas the app uses, but exact binary exploitability was not reproduced. Protocol/demuxer restrictions do not prove decoder safety. A reviewed engine refresh must update hashes, provenance, notices and rerun HEIC/GIF/conversion fixtures together. PDFium is in-process; input/page/pixel limits and disabled V8/XFA do not provide a process memory/time sandbox or prove malformed documents harmless.

Downloader artwork is still loaded directly by WebView image elements with `no-referrer`; it has no application-enforced transfer/decoded-pixel cap before WebView decoding. The bounded Queue copies and persistent thumbnail cache do not bound that initial remote image. Renderer memory exhaustion from hostile artwork remains an unverified concern; the extension's separate bounded poster fetcher does not cover desktop artwork.

### Build versus distribution

- No known source/resource blocker to local Windows x64 MSVC compilation was found. Identity/version remain `com.clipclipgo.app` / `0.1.0`; executable/package names remain unchanged. Engine/DLL resolution is relative to the executable, frontend fonts are offline, and runtime History/cache/bridge writes use per-user locations. Final application linking and installed paths still require the subsequent build/manual checks.
- **Public redistribution remains blocked:** exact FFmpeg and yt-dlp/PyInstaller corresponding source/build materials and source-delivery method are not assembled; the complete distribution dependency-notice/license review is unfinished. Existing notices/provenance do not satisfy this by themselves.
- **Installer lifecycle remains incomplete:** no WiX hooks currently maintain/remove the user-created HKCU bridge and LocalAppData host copy across upgrades, install moves or uninstall. In-app ownership-checked removal exists, but MSI defaults do not own these runtime-created resources. Installer integration must preserve foreign registrations and user History/downloads, and work in the correct user context. Do not advertise automated bridge uninstall until implemented and manually tested.
- Publisher identity, chosen application distribution license and signing identity/certificate are not supplied. Signing is not needed for local compilation. Chrome store ID/listing remain intentionally unset and are optional for the supported unpacked workflow; do not invent them.

After reviewing these changes, the next local debug build command (not run by this audit) is:

```powershell
$env:CARGO_HOME="$PWD/.cargo-cache"
$env:CARGO_NET_OFFLINE="true"
npm run tauri -- build --debug --no-bundle
```

For a fresh environment, use `npm ci` and the documented preparation hooks with network access first. A later release build without an installer is `npm run tauri -- build --no-bundle`; an MSI build is `npm run tauri -- build --bundles msi` only after distribution/lifecycle blockers are resolved. The existing `desktop:build` hook compiles/stages the native host automatically. Do not copy the main executable alone.

Manual acceptance: native choose/save/drop paths and collision/cancel behavior; representative HEIC/GIF/video/image/text/PDF jobs and queue close/cancellation; History thumbnails after restart and disposable-output recycling/recovery including locks/partial failure; Chrome load/reload/grant/revoke/regrant/redirect/SPA/native reconnect; Windows acrylic/opaque themes, corners, resizing and scaling. After packaging is authorized, check custom/per-user/Program Files paths, upgrade/move/uninstall ownership and resource completeness. Fixture tests do not establish those results.

## Authorized NSIS build follow-up — 2026-11-29

The current packaging target is unsigned Windows x64 NSIS, current-user scope,
with offline WebView2 provisioning and installer Terms and Conditions. The
original first-party code now uses MIT by explicit owner choice; branding has a
separate policy. Publisher/signing identity is not invented. No installer is run
by the build/inspection process. Historical audit results above remain historical.

`NSIS_HOOK_PREUNINSTALL` invokes the narrow `--installer-remove-bridge` path before
removing the app. It reuses current-user ownership/reparse checks, preserves
foreign registrations, and aborts on unsafe/locked owned cleanup. The ordinary
upgrade uninstaller uses the same hook. The extension is never force-installed;
load the installed `extension` folder through the existing guided workflow.
History, thumbnails, downloads, and shared WebView2 are not removed by this hook.
A moved install with eligible recognizable orphaned state is repaired automatically
by installed app 0.1.4, using the current host in a derived per-installation user-data
directory and retaining old files. It also refreshes a recognized older host for
the same desktop path. Live other/development installations require explicit setup.
Unknown ownership remains blocked; an old executable is not required for recognized
legacy state. See [bridge recovery](browser-companion.md#desktop-bridge-recovery-app-014).
Installer cleanup supplies its version; mismatched old cleanup and registrations
owned by newer/different installations are skipped without deleting their files.
Upgrade/uninstall behavior remains a manual acceptance item.

Build with `scripts/build-windows-installer.ps1`, which remaps workspace paths in
Rust diagnostics and leaves all source/build trees intact. Supporting release
notes describe exact payload inspection, signing status, supported Windows and
outstanding public-distribution blockers. No architecture other than x64 is built.

The setup executable embeds the production app, `runtime/` engines and host,
`extension/`, `pdf/`, local fonts/icons/notices/terms and Microsoft's offline
WebView2 installer. No loose candidate-folder file is read during installation
or normal runtime. End users need only the setup executable; they must retain
the installed resources. Internet is still needed for media downloads, and
Chrome/its manually loaded companion are optional browser-handoff prerequisites.
Source/compliance archives are distribution obligations, not runtime sidecars;
checksums/manifests/notes are verification/documentation. The 0.1.1 candidate and
subsequent rebuilds remain held from public upload until the existing exact
FFmpeg/yt-dlp source/build-closure and final engine-notice gaps are resolved.
Personal portfolio/GitHub-only purpose does not waive those requirements.

## 1.1.0 Windows icon and terms

Windows app/default window, taskbar, shortcut, Apps-list and NSIS installer/uninstaller icon references use the multi-resolution #181818 rounded-square variant. Internal sidebar/splash/extension marks remain separate and unchanged. Existing upgrade identity and AppUserModelID behavior are retained. Native shell/cache refresh is a manual check.

The installer license page and notices/ClipClipGO/TERMS.txt use the exact owner-supplied 1.1.0 terms. Generated NSIS license encoding may differ, but paragraph text must match and the license page precedes directory selection. RELEASE-NOTES.md beside the setup retains the explicit public-distribution hold; source/material archives remain supporting assets rather than runtime prerequisites.
