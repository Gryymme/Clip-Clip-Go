import type {ResolvedTheme} from './theme';

// Serialize native mutations; only the latest request may expose transparency.
export function appearanceDriver(apply: (dark:boolean, glass:boolean)=>Promise<boolean>, commit:(active:boolean)=>void) {
  let latest: {theme:ResolvedTheme; glass:boolean} | undefined;
  let running = false;
  async function drain() {
    if (running) return;
    running = true;
    try {
      while (latest) {
        const request = latest;
        let active = false;
        try { active = await apply(request.theme === 'dark', request.glass); } catch {}
        if (request === latest) { latest = undefined; commit(request.glass && active); }
      }
    } finally { running = false; }
  }
  return (theme:ResolvedTheme, glass:boolean) => {
    latest = {theme, glass};
    if (!glass) commit(false);
    void drain();
  };
}
