import {invoke, isTauri} from '@tauri-apps/api/core';
import {themeController, type ResolvedTheme} from './theme';
import {appearanceDriver} from './nativeAppearance';
import {afterMainCommit} from './mainStartup';

let applied = false;
let clearThemeMotion: ReturnType<typeof setTimeout>;
let resolved: ResolvedTheme = 'light';
let glass = false;
let started = false;
const root = document.documentElement;
const nativeAppearance = appearanceDriver(
  (dark, glass) => isTauri() ? invoke<boolean>('set_appearance', {dark, glass}) : Promise.resolve(false),
  active => {
    if (root.hasAttribute('data-glass') !== active) {
      // Alpha must settle before the native backdrop is exposed/removed.
      // Otherwise the theme color transition can briefly reveal clear pixels.
      root.classList.add('backdrop-changing');
      requestAnimationFrame(()=>requestAnimationFrame(()=>root.classList.remove('backdrop-changing')));
    }
    root.toggleAttribute('data-glass', active);
    root.dataset.backdrop = active ? 'acrylic' : 'solid';
    window.dispatchEvent(new Event('appearance-applied'));
  },
);

// Synchronous base colors before React renders; glass is exposed only after a
// successful native result. Preserve the existing preference and System mode.
export const theme = themeController(
  {getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},
  matchMedia('(prefers-color-scheme: dark)'),
  (value, preference) => {
    if (applied && root.dataset.theme !== value) {
      root.classList.add('theme-changing');
      void root.offsetWidth;
      clearTimeout(clearThemeMotion);
      clearThemeMotion = setTimeout(()=>root.classList.remove('theme-changing'), 180);
    }
    root.dataset.theme = resolved = value;
    root.style.colorScheme = value;
    glass = preference === 'system' || preference.startsWith('glass-');
    if (started) nativeAppearance(value, glass);
    applied = true;
  },
);
// Recheck read-only Windows policy while glass is selected. Native code caches
// unchanged effects. Visibility/focus handles changes made while minimized.
function refresh() { if (glass && !document.hidden) nativeAppearance(resolved, glass); }
afterMainCommit(() => {
  started = true;
  nativeAppearance(resolved, glass);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  if (isTauri()) setInterval(refresh, 3000);
});
