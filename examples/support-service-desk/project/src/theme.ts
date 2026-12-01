/**
 * Light and dark. The pre-paint script in index.html has already set `data-theme`; this keeps the
 * toggle and the stored choice in step. Nothing here is drawn by a library, so a theme change is
 * only a change of CSS tokens.
 */

const KEY = 'bug-reporter.theme';

export const createThemeToggle = (button: HTMLButtonElement): void => {
  const sync = () => button.setAttribute('aria-pressed', String(document.documentElement.dataset.theme === 'dark'));
  button.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // The choice lasts until the page closes.
    }
    sync();
  });
  sync();
};
