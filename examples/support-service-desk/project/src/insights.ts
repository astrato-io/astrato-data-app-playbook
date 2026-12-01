/**
 * Three cards that sit beside the table: days to Done by priority, the top reporters and who has
 * been commenting. Each loads on its own, so a slow one does not hold up the others; each keeps only
 * the newest answer when filters change quickly, shows its previous figures faded while a new answer
 * loads, and on failure says so in the card with a Retry that re-runs only that card's query.
 */

import { PRIORITIES } from './config';
import type { Data, Ranked, User } from './data';
import { afterPaint } from './motion';
import type { SelectionLike } from './runtime';
import { avatar, button, el, integer, reasonOf, segmented } from './ui';

interface Card {
  readonly element: HTMLElement;
  refresh(applied: readonly SelectionLike[]): Promise<void>;
}

/** A load counter per card: two quick refreshes start two queries, and only the newest may paint. */
const newest = () => {
  let latest = 0;
  return { next: () => ++latest, isLatest: (n: number) => n === latest };
};

const shell = (title: string, subtitle: string) => {
  const root = el('article', 'card');
  const head = el('header', 'card-head');
  const titles = el('div');
  titles.append(el('h2', 'card-title', title), el('p', 'card-sub', subtitle));
  head.append(titles);
  const body = el('div', 'card-body');
  root.append(head, body);
  return { root, head, body };
};

/** Hides the rows that would be cut by the card's edge, so a list ends on a whole row at any height. */
const fitRows = (body: HTMLElement): void => {
  const apply = () => {
    for (const item of body.querySelectorAll<HTMLElement>('.person')) {
      item.hidden = false;
      item.hidden = item.offsetTop + item.offsetHeight > body.clientHeight;
    }
  };
  apply();
  requestAnimationFrame(apply);
};
const watch = (body: HTMLElement): void => {
  new ResizeObserver(() => fitRows(body)).observe(body);
};

const empty = (text: string): HTMLElement => el('p', 'empty', text);

const failure = (error: unknown, retry: () => void): HTMLElement => {
  const box = el('div', 'card-error');
  box.setAttribute('role', 'group');
  box.append(el('p', 'empty', `This card could not be loaded. ${reasonOf(error)}`), button('link-button', 'Retry', retry));
  return box;
};

export const createDaysToDone = (data: Data): Card => {
  const { root, body } = shell('Days to Done', 'Average days open of finished bugs');
  root.classList.add('card--days');
  const guard = newest();
  let last: readonly SelectionLike[] = [];
  const load = async () => {
    const run = guard.next();
    body.classList.add('is-loading');
    try {
      const rows = await data.daysToDone(last);
      if (!guard.isLatest(run)) return;
      body.classList.remove('is-loading');
      const ordered = PRIORITIES.flatMap((p) => {
        const row = rows.find((r) => r.priority === p.name);
        return row ? [{ ...p, ...row }] : [];
      });
      if (ordered.length === 0) {
        body.replaceChildren(empty('No finished bugs in this filter.'));
        return;
      }
      const max = Math.max(...ordered.map((r) => r.days), 1);
      const list = el('ul', 'bars');
      for (const row of ordered) {
        const item = el('li', 'bar');
        const track = el('span', 'bar-track');
        const fill = el('span', `bar-fill tone-${row.tone}`);
        fill.style.setProperty('--w', String(row.days / max));
        track.append(fill);
        item.append(el('span', 'bar-label', row.name), track, el('span', 'bar-value', integer.format(Math.round(row.days))));
        item.title = `${integer.format(row.bugs)} finished ${row.name.toLowerCase()} bugs`;
        list.append(item);
      }
      body.replaceChildren(list);
      afterPaint(() => list.classList.add('is-in'));
    } catch (error) {
      if (!guard.isLatest(run)) return;
      console.error('Days to Done failed', error);
      body.classList.remove('is-loading');
      body.replaceChildren(failure(error, () => void load()));
    }
  };
  return {
    element: root,
    refresh: (applied) => {
      last = applied;
      return load();
    },
  };
};

const people = (rows: readonly Ranked[], users: ReadonlyMap<string, User>, none: string): HTMLElement => {
  if (rows.length === 0) return empty(none);
  const list = el('ol', 'people');
  rows.forEach((row, index) => {
    const user = users.get(row.email);
    const item = el('li', 'person');
    item.style.setProperty('--i', String(index));
    item.append(avatar(user, row.email, 'md'), el('span', 'person-name', user?.name || row.email), el('span', 'person-count', integer.format(row.value)));
    list.append(item);
  });
  return list;
};

export const createTopReporters = (data: Data, users: () => ReadonlyMap<string, User>): Card => {
  const { root, head, body } = shell('Top reporters', 'Bugs raised, most first');
  watch(body);
  let recent = true;
  let last: readonly SelectionLike[] = [];
  const guard = newest();
  const load = async () => {
    const run = guard.next();
    body.classList.add('is-loading');
    try {
      const rows = (await data.topReporters(last, recent)).slice(0, 10);
      if (!guard.isLatest(run)) return;
      body.classList.remove('is-loading');
      body.replaceChildren(people(rows, users(), 'Nobody raised a bug in this filter.'));
      fitRows(body);
    } catch (error) {
      if (!guard.isLatest(run)) return;
      console.error('Top reporters failed', error);
      body.classList.remove('is-loading');
      body.replaceChildren(failure(error, () => void load()));
    }
  };
  head.append(
    segmented('Reporter window', [{ id: 'all', label: 'All time' }, { id: '30', label: '30 days' }], '30', (value) => {
      recent = value === '30';
      void load();
    }).element,
  );
  return {
    element: root,
    refresh: (applied) => {
      last = applied;
      return load();
    },
  };
};

export const createActive = (data: Data, users: () => ReadonlyMap<string, User>): Card => {
  const { root, head, body } = shell('Who is active', 'Comments made');
  watch(body);
  let days = 30;
  let last: readonly SelectionLike[] = [];
  const guard = newest();
  const load = async () => {
    const run = guard.next();
    body.classList.add('is-loading');
    try {
      const rows = (await data.activeCommenters(last, days)).slice(0, 10);
      if (!guard.isLatest(run)) return;
      body.classList.remove('is-loading');
      body.replaceChildren(people(rows, users(), `Nobody commented in the last ${days} days.`));
      fitRows(body);
    } catch (error) {
      if (!guard.isLatest(run)) return;
      console.error('Active commenters failed', error);
      body.classList.remove('is-loading');
      body.replaceChildren(failure(error, () => void load()));
    }
  };
  head.append(
    segmented(
      'Comment window',
      [{ id: '7', label: '7 d' }, { id: '30', label: '30 d' }, { id: '90', label: '90 d' }],
      '30',
      (value) => {
        days = Number(value);
        void load();
      },
    ).element,
  );
  return {
    element: root,
    refresh: (applied) => {
      last = applied;
      return load();
    },
  };
};
