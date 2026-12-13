export type Theme = 'dark' | 'light';
export function applyTheme(t: Theme) {
  const c = document.documentElement.classList; c.toggle('light', t === 'light'); c.toggle('dark', t === 'dark');
  try { localStorage.setItem('p27-theme', t); } catch { /* private mode */ }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0a0b0c' : '#f5f6f5');
}
