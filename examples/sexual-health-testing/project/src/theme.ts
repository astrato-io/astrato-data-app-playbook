/**
 * Dark and light. The pre-paint script in index.html has already set `data-theme`; this keeps the
 * toggle and the stored choice in step. Chart colours are read from the `--c-*` tokens in
 * styles.css, which are plain hex because the chart operations accept nothing else (an 8-digit
 * hex carries the alpha), so the page and the charts cannot drift apart.
 */

export interface Palette {
  readonly ink: string;
  readonly muted: string;
  readonly line: string;
  readonly grid: string;
  readonly hover: string;
  readonly series: string;
  /** The six-colour category palette. */
  readonly categories: readonly string[];
  readonly dark: boolean;
}

const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const palette = (): Palette => ({
  ink: token('--c-ink'),
  muted: token('--c-muted'),
  line: token('--c-line'),
  grid: token('--c-grid'),
  hover: token('--c-hover'),
  series: token('--cat-1'),
  categories: [1, 2, 3, 4, 5, 6].map((n) => token(`--cat-${n}`)),
  dark: document.documentElement.dataset.theme === 'dark',
});

const KEY = 'sexual-health-testing.theme';

export const createThemeToggle = (button: HTMLButtonElement, restyle: () => Promise<void>): void => {
  // Light is the default: teal and mint on white. A stored choice wins.
  let choice: 'light' | 'dark' = 'light';
  try {
    const stored = localStorage.getItem(KEY);
    if (stored === 'light' || stored === 'dark') choice = stored;
  } catch {
    // Storage blocked: light, until the reader chooses.
  }
  // Restyles run in order, so a quick second switch cannot finish before the first.
  let restyles = Promise.resolve();

  const apply = () => {
    const before = document.documentElement.dataset.theme;
    document.documentElement.dataset.theme = choice;
    button.setAttribute('aria-pressed', String(choice === 'dark'));
    if (choice !== before) {
      restyles = restyles.then(restyle).catch((error: unknown) => console.error('Restyle failed', error));
    }
  };

  button.addEventListener('click', () => {
    choice = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    try {
      localStorage.setItem(KEY, choice);
    } catch {
      // The choice lasts until the page closes.
    }
    apply();
  });
  apply();
};
