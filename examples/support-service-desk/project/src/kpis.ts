/**
 * The headline cards: all bugs with a sparkline of when they were raised, and raised / completed
 * this week against the week before. Figures count up; the sparkline draws itself in. A card keeps
 * the same box while it loads, updates or fails, so nothing below it moves.
 */

import type { BugRow, Kpis } from './data';
import { afterPaint, countUp } from './motion';
import { button, el, integer, svg } from './ui';

const MONTHS = 24;

const monthIndex = (ms: number, now: Date): number => (now.getFullYear() - new Date(ms).getFullYear()) * 12 + now.getMonth() - new Date(ms).getMonth();

/** Bugs raised per month for the last two years, oldest first. */
export const monthlyRaised = (bugs: readonly BugRow[], now = new Date()): number[] => {
  const counts = new Array<number>(MONTHS).fill(0);
  for (const bug of bugs) {
    const back = monthIndex(bug.createdAt, now);
    if (bug.createdAt > 0 && back >= 0 && back < MONTHS) counts[MONTHS - 1 - back]! += 1;
  }
  return counts;
};

const sparkline = (counts: readonly number[]): SVGSVGElement => {
  const width = 200;
  const height = 56;
  const max = Math.max(...counts, 1);
  const points = counts.map((c, i) => [(i / (counts.length - 1)) * width, height - 4 - (c / max) * (height - 12)] as const);
  const line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const node = svg(
    `0 0 ${width} ${height}`,
    `<path class="spark-area" d="${line} L${width} ${height} L0 ${height} Z"/><path class="spark-line" pathLength="1" d="${line}"/>`,
    'spark',
  );
  // The box is fixed by the card, so the drawing stretches to it.
  node.setAttribute('preserveAspectRatio', 'none');
  return node;
};

interface Delta {
  readonly node: HTMLElement;
  set(now: number, before: number, upIsGood: boolean): void;
  clear(text: string): void;
}

const delta = (): Delta => {
  const node = el('p', 'delta');
  return {
    node,
    set(now, before, upIsGood) {
      node.className = 'delta';
      if (before === 0 && now === 0) {
        node.textContent = 'No change';
        return;
      }
      if (before === 0) {
        node.textContent = `${integer.format(now)} new, none the week before`;
        node.classList.add(upIsGood ? 'is-good' : 'is-bad');
        return;
      }
      const pct = Math.round(((now - before) / before) * 100);
      const arrow = pct > 0 ? '▲' : pct < 0 ? '▼' : '■';
      node.textContent = `${arrow} ${Math.abs(pct)}% vs ${integer.format(before)} the week before`;
      if (pct !== 0) node.classList.add((pct > 0) === upIsGood ? 'is-good' : 'is-bad');
    },
    clear(text) {
      node.className = 'delta';
      node.textContent = text;
    },
  };
};

const WEEKS = 12;

/** Twelve weekly bars, oldest first: the last is this week and the one before it last week, both highlighted. */
const weeklyBars = (counts: readonly number[], labels: readonly string[], noun: string): SVGSVGElement => {
  const max = Math.max(...counts, 1);
  const bars = counts
    .map((count, i) => {
      const height = Math.max(count === 0 ? 1 : 3, (count / max) * 36);
      const role = i === counts.length - 1 ? ' bar--current' : i === counts.length - 2 ? ' bar--previous' : '';
      return `<rect class="bar${role}" x="${i * 10 + 1}" y="${(40 - height).toFixed(1)}" width="8" height="${height.toFixed(1)}" rx="1.5" data-label="${labels[i]}" data-count="${count}" data-noun="${noun}" data-role="${role.trim()}"></rect>`;
    })
    .join('');
  const node = svg(`0 0 ${counts.length * 10} 40`, bars, 'trend');
  node.setAttribute('preserveAspectRatio', 'none');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', `${noun} per week over the last ${counts.length} weeks; this week and last week highlighted`);
  node.removeAttribute('aria-hidden');
  return node;
};

/** An HTML tooltip over the bars: the week, the count and whether it is one of the two highlighted weeks. */
const attachTip = (host: HTMLElement, chart: SVGSVGElement): void => {
  const tip = el('div', 'tip');
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  host.append(tip);
  const ROLE: Record<string, string> = { 'bar--current': 'This week', 'bar--previous': 'Last week' };
  chart.addEventListener('pointerover', (event) => {
    const bar = (event.target as Element).closest<SVGRectElement>('rect.bar');
    if (!bar) return;
    tip.replaceChildren(
      el('strong', '', ROLE[bar.dataset.role ?? ''] ?? 'Earlier'),
      el('span', '', bar.dataset.label ?? ''),
      el('span', 'tip__count', `${integer.format(Number(bar.dataset.count))} ${bar.dataset.noun}`),
    );
    const box = host.getBoundingClientRect();
    const at = bar.getBoundingClientRect();
    tip.hidden = false;
    // Centred over the bar, kept inside the host so the first and last bars do not run off the card.
    const half = tip.offsetWidth / 2;
    const centre = Math.min(Math.max(at.left + at.width / 2 - box.left, half), box.width - half);
    tip.style.left = `${centre}px`;
    tip.style.top = `${at.top - box.top - tip.offsetHeight - 6}px`;
  });
  chart.addEventListener('pointerleave', () => {
    tip.hidden = true;
  });
};

export interface Trend {
  /** Per week, oldest first; the last is this week. */
  readonly counts: readonly number[];
  /** The last day of each week, as text, for the tooltips. */
  readonly labels: readonly string[];
}

export interface HeadlineCards {
  readonly elements: readonly HTMLElement[];
  /** Every figure and the sparkline. */
  update(kpis: Kpis, bugs: readonly BugRow[]): void;
  /** The figures only, for a change that cannot have altered the history the sparkline draws. */
  updateNumbers(kpis: Kpis): void;
  loading(): void;
  failed(message: string, retry: (() => void) | undefined): void;
  /** The weekly bars under the raised and completed figures. */
  setTrends(raised: Trend, completed: Trend): void;
  /** Says which dates the two week cards cover, since the window ends at the latest date in the data. */
  setPeriod(text: string): void;
}

export const createHeadlineCards = (): HeadlineCards => {
  const card = (className: string, title: string, subtitle: string) => {
    const root = el('article', `card kpi ${className}`);
    const head = el('header', 'card-head');
    head.append(el('h2', 'card-title', title), el('p', 'card-sub', subtitle));
    const value = el('p', 'kpi-value', '–');
    root.append(head, value);
    return { root, value, sub: head.querySelector('.card-sub')! };
  };

  const total = card('kpi--total', 'Total bugs', 'In the current filter');
  const sparkHost = el('div', 'spark-host');
  total.root.append(sparkHost, el('p', 'card-note', 'Raised per month, last two years'));

  const raised = card('kpi--raised', 'Raised this week', 'Last 7 days against the week before');
  const raisedDelta = delta();
  const raisedTrend = el('div', 'trend-host');
  raised.root.append(raisedTrend, raisedDelta.node);

  const done = card('kpi--done', 'Completed this week', 'Last 7 days against the week before');
  const doneDelta = delta();
  const doneTrend = el('div', 'trend-host');
  done.root.append(doneTrend, doneDelta.node);

  const roots = [total.root, raised.root, done.root];
  const retryButton = button('link-button kpi-retry', 'Retry', () => undefined);
  retryButton.hidden = true;
  total.root.append(retryButton);
  let retryNow: (() => void) | undefined;
  retryButton.addEventListener('click', () => retryNow?.());

  const figures = (kpis: Kpis) => {
    countUp(total.value, kpis.total, (v) => integer.format(Math.round(v)));
    countUp(raised.value, kpis.raisedWeek, (v) => integer.format(Math.round(v)));
    countUp(done.value, kpis.resolvedWeek, (v) => integer.format(Math.round(v)));
    raisedDelta.set(kpis.raisedWeek, kpis.raisedPrev, false);
    doneDelta.set(kpis.resolvedWeek, kpis.resolvedPrev, true);
    retryButton.hidden = true;
    for (const root of roots) {
      root.classList.remove('is-loading', 'is-failed');
    }
  };

  return {
    elements: roots,
    loading: () => roots.forEach((root) => root.classList.add('is-loading')),
    updateNumbers: figures,
    setTrends(r, c) {
      for (const [host, trend, noun] of [[raisedTrend, r, 'bugs raised'], [doneTrend, c, 'bugs completed']] as const) {
        const chart = weeklyBars(trend.counts.slice(-WEEKS), trend.labels.slice(-WEEKS), noun);
        host.replaceChildren(chart);
        attachTip(host, chart);
      }
    },
    setPeriod(text) {
      raised.sub.textContent = text;
      done.sub.textContent = text;
    },
    update(kpis, bugs) {
      figures(kpis);
      const spark = sparkline(monthlyRaised(bugs));
      sparkHost.replaceChildren(spark);
      afterPaint(() => spark.classList.add('is-in'));
    },
    failed(message, retry) {
      for (const root of roots) {
        root.classList.remove('is-loading');
        root.classList.add('is-failed');
      }
      for (const value of [total.value, raised.value, done.value]) {
        delete value.dataset.value;
        value.textContent = '–';
      }
      sparkHost.replaceChildren();
      raisedDelta.clear(message);
      doneDelta.clear(message);
      retryNow = retry;
      retryButton.hidden = retry === undefined;
    },
  };
};
