/** Chart colours read from the page's CSS tokens, so mounted objects and the page cannot drift apart. */
export interface Palette {
  readonly ink: string;
  readonly muted: string;
  readonly line: string;
  readonly surface: string;
  readonly series1: string;
  readonly categories: readonly string[];
}

const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const palette = (): Palette => ({
  ink: token('--ink'),
  muted: token('--mute'),
  line: token('--rule'),
  surface: token('--card'),
  series1: token('--navy'),
  categories: [1, 2, 3, 4, 5, 6].map((n) => token(`--cat-${n}`)),
});
