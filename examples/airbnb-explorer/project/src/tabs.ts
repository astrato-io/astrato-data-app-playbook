/**
 * The category bar: underline tabs with a line icon over each label, as in the design system's
 * Tabs component. A tab's charts are mounted the first time it opens and kept after that, hidden,
 * so switching back is instant and keeps each chart's drill path.
 */

import type { TabConfig } from './config';

/** 24px line icons in the design system's weight: a 2px stroke, round joins, no fill. */
const ICONS: Record<string, string> = {
  home: '<path d="M4 11.5 12 4l8 7.5"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
  map: '<path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
  mapfold: '<path d="m3.5 6.5 5.5-2.5 6 2.5 5.5-2.5v13.5l-5.5 2.5-6-2.5-5.5 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
  host: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6"/>',
  star: '<path d="m12 3.8 2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.7-5 2.7.9-5.6-4-3.9 5.6-.8z"/>',
  table: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M4 14.5h16M10 10v9"/>',
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
};

const icon = (name: string): SVGSVGElement => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('tab-icon');
  svg.innerHTML = ICONS[name] ?? ICONS.home!;
  return svg;
};

export interface TabBar {
  readonly element: HTMLElement;
  select(id: string): void;
}

export const createTabBar = (tabs: readonly TabConfig[], onSelect: (tab: TabConfig) => void): TabBar => {
  const element = document.createElement('nav');
  element.className = 'tabs';
  element.setAttribute('role', 'tablist');
  element.setAttribute('aria-label', 'Dashboard pages');

  const buttons = tabs.map((tab) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tab';
    button.setAttribute('role', 'tab');
    button.dataset.tab = tab.id;
    const label = document.createElement('span');
    label.className = 'tab-label';
    label.textContent = tab.label;
    button.append(icon(tab.icon), label);
    button.addEventListener('click', () => select(tab.id));
    element.append(button);
    return button;
  });

  // Arrow keys move along the bar, as a tablist should.
  element.addEventListener('keydown', (event) => {
    const index = buttons.findIndex((button) => button === document.activeElement);
    if (index === -1 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const next = buttons[(index + (event.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length]!;
    next.focus();
    next.click();
  });

  const select = (id: string) => {
    const tab = tabs.find((candidate) => candidate.id === id) ?? tabs[0]!;
    buttons.forEach((button) => {
      const on = button.dataset.tab === tab.id;
      button.setAttribute('aria-selected', String(on));
      button.tabIndex = on ? 0 : -1;
    });
    onSelect(tab);
  };

  return { element, select };
};
