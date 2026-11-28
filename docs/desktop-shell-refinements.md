# Desktop shell refinements — D1–D6

The custom 12px rounding experiment is abandoned. Standard Windows-managed rounding and Tauri's borderless frame replace its region, native subclass, style/frame overrides and custom resize handling. No frontend outer mask or helper window. The later requested faint outline uses DWM border color (#C0C0C0 light / #484848 dark), superseding historical border-suppression guidance below; the dark-Acrylic glow remains unconfirmed. Internal radii, frosted/opaque theme mappings and sidebar layout remain unchanged. Native corners, backing surfaces and shadows require manual verification; historical geometry/headless checks below do not establish native visual quality. See `DESIGN.md`.

## Current appearance polish — D1–D5 follow-up

The user confirmed that the corner-glow fix worked. Preserve that native path. The installed Tauri 2.12.7 integration already uses the standard `DWMWCP_ROUND` preset, which is the closest reliable result to the shared 12px container radius. The [supported Windows API](https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/ne-dwmapi-dwm_window_corner_preference) provides standard/small rounding, not a pixel radius. No native code, native clipping, shared container radius or shadow/backdrop configuration changes in this follow-up. Exact native matching remains unavailable; no new mask or cutout is introduced.

| Item | Before | After / verification |
| --- | --- | --- |
| D1 | Shared radius 12px; platform-controlled outer curve appears smaller | Retain the standard native preset and border suppression. Native rendering/scaling remains manual; no Rust check needed because native code is unchanged. |
| D2 | 20px top padding, 28px wordmark, aligned to navigation glyphs | 28px top padding, 26px wordmark, both shifted 4px left from the shared glyph-based anchor. Ordinary/minimum layout compensates bottom padding to retain the navigation baseline. Compact navigation keeps comfortable separation. |
| D3 | Glass modes displayed verbose names; solid modes displayed Light/Dark | `glass-light` → Light; `glass-dark` → Dark; `light` → Light (Opaque); `dark` → Dark (Opaque). Stored IDs, effects and opaque System Default behavior are unchanged. No migration. |
| D4 | Generic Settings paragraphs overrode the status helper's size/color/leading | Existing helper selector now has sufficient specificity; backdrop status matches descriptive helper text in all palettes. |
| D5 | Arrowed opaque tracks; main scrollport stopped at the shell's 12px right inset | WebView2 uses arrowless transparent tracks, rounded neutral 6px visible thumbs in 12px hit areas, hover/pressed feedback and native scrolling. Main scrollport reaches the right/bottom client edge; compensating padding retains content insets. Dialog scrollbars stay contained. Forced colors restores system defaults. |

Focused checks: production frontend build/typecheck, existing seven theme/navigation tests, and the existing isolated headless harness. The harness checks 24 shell and 24 modal cases plus all five actual Settings options, saved IDs/native effect arguments, restored System Default behavior, helper typography, edge placement, thumb contrast against extreme glass backgrounds, keyboard PageDown and forced-colors fallback. CSS/headless checks do not prove native corners/shadows. No extension changes, dependency installation, processing changes or Git mutations.

Files for this follow-up: `src/styles.css` (branding, helper specificity and scrollbars), `src/components/Settings.tsx` (labels/descriptions only), `scripts/check-desktop-shell.mjs` (focused verification), `DESIGN.md`, `README.md` and this report. Earlier work is retained. The earlier D1–D6 record below documents the preceding changes; this section supersedes its brand measurements and displayed theme names.

Manual follow-up: compare all four appearances over light/dark desktops, resize at minimum/ordinary sizes and check display scaling for recurring glows/seams; inspect new brand spacing and scrollbar hover/drag contrast; confirm right-edge placement, padded content, keyboard/wheel scrolling and contained modal scrolling/fixed headers. Verify high-contrast system scrollbars and that saved preferences reopen with the same actual effect.

## Rendering diagnosis and limits

Two conflicting outer shapes were confirmed in code: Windows rounded the native window, while `.app-shell` cut a separate 12px curve out of a transparent WebView. Pixels between those curves exposed the native frame/backdrop. In addition, Tauri documents a light border on undecorated windows with native shadows. That combination explains a backdrop-dependent wedge/double edge; the exact contribution of the user's GPU/display compositor still requires native verification.

| Layer | Implemented treatment |
| --- | --- |
| Native frame | Retain Tauri shadow, resizing and DWM rounding. Suppress only the optional border using `DWMWA_BORDER_COLOR` / `DWMWA_COLOR_NONE` on supported Windows 11. No extra shadows or corner patches. |
| Native material | Retain whole-window Desktop Acrylic and existing light/dark selection, cleanup and solid fallback. Changing the desktop's tint across the glass interior is intentional; a wedge or mismatched curve at its edge is not. |
| Window / WebView | Keep transparent creation/background (`#00000000`) so native Acrylic can show through. No new native window regions, per-pixel corner masks or physical-pixel radius calculations. |
| HTML / root / shell | Transparent HTML/root; shell fills the full rectangular client area with the selected solid/translucent background. No CSS outer radius, mask, border or shadow competes with Windows' one clip. |
| Inset surfaces | Sidebar/cards/controls retain the shared 12px radius inside the client area. The sidebar spans the header/content rows, starting at the 8px top inset with 12px left/bottom inset. |
| Modal | One translucent light/dark surface in actual glass mode; transparent header/body backgrounds. The stationary modal veil blurs already-rendered page content where supported. Native Acrylic still supplies desktop blur through the transparent window/shell. Solid/fallback modes use opaque dialog/menu surfaces. |

Windows exposes a corner preference, not a native pixel radius. Older Windows may retain square native corners; snapped/virtualized windows may suppress rounding. All four appearances now use the same platform-owned geometry instead of two competing curves. Native compositing, border suppression, shadows, DPI behavior and actual desktop visibility are **pending manual Windows verification**.

## D1–D6 checklist

| Item | Implementation | Automated check | Native/manual status |
| --- | --- | --- | --- |
| D1 | Sole native outer clip; optional border suppressed; shadow/Acrylic retained; no colored patches | Cargo check; computed frontend shell has no radius/mask/border/shadow in all four palettes | Pending: actual corner pixels, shadows, light/dark desktop backgrounds, resizing/scaling |
| D2 | Sidebar spans both grid rows and reaches the shell's top inset; header/dragging confined to main column | Bounds at 640×480, 1100×740, compact 320px and wide 2560px, including 200% text | Pending: native dragging/resizing feel |
| D3 | Existing chevron geometry above 28px wordmark; first two chevrons follow foreground, final chevron/GO remain #4285F4; shared glyph/inset alignment | Measured logo/wordmark left edge against navigation glyph inset; bundled production font loading | Pending: optical check on the user's display |
| D4 | More branding-to-History space; spacing-only feature grouping and bottom Settings; main Settings dividers retained | Sidebar border widths/gaps, anchored Settings, highlight after rapid navigation and resize | Pending: perceived spacing at actual display scaling |
| D5 | Theme-dependent translucent modal, transparent fixed header, faint border, stable blurred veil; solid fallback | Real modal DOM in four palettes, opaque/translucent computed surfaces, modal focus containment and inner scrolling | Pending: actual native desktop contribution beneath the modal |
| D6 | One WAAPI lifecycle, center-origin opacity/scale, no translation; interrupted opening sampled before exit; duplicate closes ignored; close restores focus once before unmount | 24 modal size/text/theme/reduced-motion cases: sampled frame geometry, monotonic opacity, repeated Close/Escape, early close, one callback/focus restoration | Pending: repeated visual opening/closing on the installed WebView2/GPU |

## Lifecycle cause and fix

The old setup dialog combined a CSS translate/scale entrance, a separate JavaScript opacity exit and a CSS backdrop exit. Effect cleanup called native `close()` and manually focused the opener again. Production CSS also normalizes `140ms` to `.14s` (and `100ms` to `.1s`); `parseFloat()` alone incorrectly passed fractions of one millisecond to WAAPI. This timing defect was reproduced using the production stylesheet during frame checks.

The new lifecycle owns both surface/backdrop animations, converts seconds to milliseconds, reads an interrupted entrance before cancelling it, ignores repeated closes, keeps both exit effects until completion and calls native dialog `close()` once before React unmounts. Native focus restoration is the only focus owner. Reduced motion skips animation, including when the preference changes during an exit. Blur stays on the stationary veil; it is never animated or attached to the scaling dialog. Header/body dimensions, scrollbars and scroll offsets remain stable during the exit.

| Before | After | Why |
| --- | --- | --- |
| Native rounded clip plus CSS 12px cutout and optional bright border | One native clip; suppress border without suppressing shadow | Remove exposed corner layers instead of covering them |
| Sidebar started below a full-width blank header | Sidebar spans both rows; header belongs only to main column | Reach the top inset without draggable sidebar controls |
| Independent centered brand / divider-based grouping | Shared icon-ink alignment and spacing-only sidebar grouping | Align content, preserve hierarchy and anchored Settings |
| Competing entrance/exit timing and duplicate focus restoration | One unit-correct lifecycle with one native focus restoration | Avoid snap close, reappearing frames, jumps and repeated-close restarts |

## Focused verification and files

- `npm --ignore-scripts run build`: frontend TypeScript and production Vite build. Skips the icon generation hook that writes extension assets.
- `node scripts/check-desktop-shell.mjs`: isolated headless Chromium with a project-local profile; 24 shell and 24 dialog cases using production CSS/fonts. No user browser, desktop, native dialog, real job or OS setting is controlled. Reports under `.engine-cache/desktop-shell/`.
- Seven existing theme/navigation tests pass. Cargo check passes with the existing project-local crate cache. No unrelated engine suites, dependency changes or Git mutations.
- The ignored preview retains Demo data / Worst case / Empty / One / 1,000 jobs plus a setup-dialog opener. Worst-case setup props include a long realistic extension path, a 32-letter ID and multilingual status text; inputs go through actual component props. No fabricated state ships in the app.
- This refinement changes only `src-tauri/src/appearance.rs` (native frame border), `src/components/AppShell.tsx` and new `BrandMark.tsx` (branding), `src/styles.css` (layout/composition), `src/companion/CompanionPanel.tsx` and new `setupDialogLifecycle.ts` (modal lifecycle), `scripts/check-desktop-shell.mjs` (focused checks), and README/DESIGN/verification documentation. Earlier working-tree changes are retained; extension assets/behavior are untouched.

## Manual Windows checklist

1. On both light and dark desktop backgrounds, compare solid Light/Dark and both Frosted Glass variations at rest and while rapidly switching. Inspect every outer corner for wedges, double outlines, square backing or colored halos; distinguish whole-surface Acrylic tint from edge defects.
2. Resize from 640×480 to ordinary/wide sizes. Repeat at 100%, 125%, 150% and 200% display scaling where available, including moving between differently scaled displays. Check for seams and retain legitimate Windows shadows.
3. Check the sidebar's top/left/bottom inset, logo/wordmark alignment to navigation icons, feature-group spacing, anchored Settings/copyright, internal navigation overflow and selection highlight. Confirm main Settings category dividers remain.
4. Open/close the companion guide repeatedly in all four themes, with short and scrolled content. Close during opening, click Close repeatedly and use Escape. Confirm no jump/slide/frame flash, a stationary title/close button, retained focus trap and one return to the opener. Repeat with reduced motion and the existing pending-operation state.
5. In glass modes, inspect dialog readability over different desktop backgrounds and page content. In a supported solid-fallback environment, confirm a coherent opaque dialog. No registry/OS settings need to be changed by the app.

Sources: [Tauri shadow/transparent window configuration](https://v2.tauri.app/reference/config/), [DWM border suppression and corner preference](https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/ne-dwmapi-dwmwindowattribute), [native rounding constraints](https://learn.microsoft.com/en-us/windows/apps/desktop/modernize/ui/apply-rounded-corners).
