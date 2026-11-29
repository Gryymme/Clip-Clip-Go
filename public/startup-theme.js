// Runs before the application module graph, using the same saved preference as theme.ts.
(() => {
  let saved = 'system';
  try { saved = localStorage.getItem('clipclipgo.theme') || 'system'; } catch {}
  const explicit = ['light', 'dark', 'glass-light', 'glass-dark'].includes(saved);
  document.documentElement.dataset.theme = explicit ? saved.endsWith('dark') ? 'dark' : 'light' : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.startup = 'loading';
})();
