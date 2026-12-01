/**
 * The "Show bugs" table. The engine returns every bug in the current filter once; the status scope,
 * the search box, the sort and the paging all happen here, so they cost no query. The table scrolls
 * inside a fixed-height region with its header row pinned, so a long page of bugs never moves the
 * cards around it, and every state (loading, empty, failed) keeps that same box.
 */

import { priorityOf, SCOPES, type Scope } from './config';
import type { BugRow, User } from './data';
import { ago, avatar, button, el, fullDate, icon, integer, priorityLabel, segmented, statusPill } from './ui';

const PAGE = 25;
const ROW_H = 44;
/** Wide and tall enough, the page fits the window and the table pages instead of scrolling. */
const FIT = window.matchMedia('(min-width: 1101px) and (min-height: 720px)');
const SKELETON_ROWS = 8;

type SortKey = 'id' | 'title' | 'status' | 'priority' | 'assignee' | 'updatedAt';

const COLUMNS: readonly { readonly key: SortKey | undefined; readonly label: string; readonly className: string }[] = [
  { key: undefined, label: '', className: 'col-open' },
  { key: 'id', label: 'Bug', className: 'col-id' },
  { key: 'title', label: 'Title', className: 'col-title' },
  { key: 'status', label: 'Status', className: 'col-status' },
  { key: 'priority', label: 'Priority', className: 'col-priority' },
  { key: 'assignee', label: 'Assignee', className: 'col-assignee' },
  { key: 'updatedAt', label: 'Updated', className: 'col-when' },
];

export interface BugTableOptions {
  onOpen(id: number): void;
  /** The pointer or keyboard has reached a row: a good moment to load what its panel will show. */
  onPrefetch?(id: number): void;
  /** The rows now on screen, so the first ones can be loaded before anyone reaches for them. */
  onVisible?(ids: number[]): void;
}

export interface BugTable {
  readonly element: HTMLElement;
  setRows(rows: readonly BugRow[]): void;
  setUsers(users: ReadonlyMap<string, User>): void;
  /** Reflect a saved change in the row without another query. */
  patch(id: number, changes: Partial<BugRow>): void;
  /** Marks the row whose panel is open. */
  setOpen(id: number | undefined): void;
  loading(): void;
  fail(message: string, retry: (() => void) | undefined): void;
}

export const createBugTable = (options: BugTableOptions): BugTable => {
  const element = el('article', 'card card--table');
  const head = el('header', 'card-head');
  const titles = el('div');
  const count = el('p', 'card-sub');
  count.setAttribute('aria-live', 'polite');
  titles.append(el('h2', 'card-title', 'Show bugs'), count);
  head.append(titles);

  let scope: Scope = 'all';
  const scopeBar = segmented('Status', SCOPES, scope, (value) => {
    scope = value;
    shown = PAGE;
    page = 0;
    draw();
  });

  let query = '';
  const search = el('label', 'search');
  const input = el('input');
  input.type = 'search';
  input.placeholder = 'Search id or title';
  input.setAttribute('aria-label', 'Search bugs by id or title');
  input.addEventListener('input', () => {
    query = input.value.trim().toLowerCase();
    shown = PAGE;
    page = 0;
    draw();
  });
  search.append(icon('search'), input);

  const tools = el('div', 'table-tools');
  tools.append(scopeBar.element, search);

  const wrap = el('div', 'table-wrap');
  const table = el('table', 'bugs');
  const headRow = el('tr');
  let sortKey: SortKey = 'updatedAt';
  let sortDir: 1 | -1 = -1;
  const headCells = COLUMNS.map((column) => {
    const cell = el('th', column.className);
    cell.scope = 'col';
    if (column.key) {
      const key = column.key;
      const sort = button('sort', column.label, () => {
        sortDir = sortKey === key ? (sortDir === 1 ? -1 : 1) : key === 'updatedAt' || key === 'priority' ? -1 : 1;
        sortKey = key;
        page = 0;
        draw();
      });
      cell.append(sort);
    } else {
      cell.append(el('span', 'sr-only', 'Open'));
    }
    headRow.append(cell);
    return { column, cell };
  });
  const thead = el('thead');
  thead.append(headRow);
  const body = el('tbody');
  table.append(thead, body);
  wrap.append(table);

  const foot = el('footer', 'table-foot');
  const message = el('div', 'table-message');
  message.hidden = true;
  const messageText = el('p', 'empty');
  const messageAction = el('button', 'link-button');
  messageAction.type = 'button';
  messageAction.hidden = true;
  message.append(messageText, messageAction);
  wrap.append(message);
  element.append(head, tools, wrap, foot);

  let rows: BugRow[] = [];
  let users: ReadonlyMap<string, User> = new Map();
  let shown = PAGE;
  let page = 0;
  let size = 10;
  let openId: number | undefined;
  let onMessageAction: () => void = () => undefined;
  messageAction.addEventListener('click', () => onMessageAction());

  const nameOf = (email: string): string => users.get(email)?.name || email;

  const inScope = (row: BugRow, id: Scope): boolean => {
    const statuses = SCOPES.find((s) => s.id === id)?.statuses;
    return !statuses || statuses.includes(row.status);
  };

  const matches = (row: BugRow): boolean =>
    inScope(row, scope) && (!query || String(row.id).includes(query) || row.title.toLowerCase().includes(query));

  const compare = (a: BugRow, b: BugRow): number => {
    const x = sortKey === 'assignee' ? nameOf(a.assignee).toLowerCase() : a[sortKey];
    const y = sortKey === 'assignee' ? nameOf(b.assignee).toLowerCase() : b[sortKey];
    const order = typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y) : Number(x) - Number(y);
    return order !== 0 ? order * sortDir : b.id - a.id;
  };

  const rowNode = (row: BugRow, index: number): HTMLElement => {
    const tr = el('tr', 'bug-row');
    tr.style.setProperty('--i', String(index % PAGE));
    tr.dataset.id = String(row.id);
    if (row.id === openId) tr.classList.add('is-open');
    const open = el('td', 'col-open');
    const trigger = button('open', '', () => options.onOpen(row.id));
    trigger.setAttribute('aria-label', `Open bug ${row.id}: ${row.title}`);
    trigger.append(icon('open'));
    open.append(trigger);
    const priority = priorityOf(row.priority);
    const assignee = el('td', 'col-assignee');
    if (row.assignee) {
      const person = el('span', 'who');
      person.append(avatar(users.get(row.assignee), row.assignee), el('span', 'who-name', nameOf(row.assignee)));
      assignee.append(person);
    } else {
      assignee.append(el('span', 'unassigned', 'Unassigned'));
    }
    const when = el('td', 'col-when');
    const ageText = el('span', 'when', ago(row.updatedAt));
    ageText.title = `${fullDate(row.updatedAt)}${row.updatedBy ? ` by ${nameOf(row.updatedBy)}` : ''}`;
    when.append(ageText);
    const title = el('td', 'col-title');
    title.append(el('span', 'title-text', row.title));
    const status = el('td', 'col-status');
    status.append(statusPill(row.status));
    const prio = el('td', 'col-priority');
    prio.append(priority ? priorityLabel(priority.tone, priority.name) : el('span', 'priority', '–'));
    tr.append(open, el('td', 'col-id', String(row.id)), title, status, prio, assignee, when);
    tr.addEventListener('pointerenter', () => options.onPrefetch?.(row.id));
    tr.addEventListener('pointerdown', () => options.onPrefetch?.(row.id));
    tr.addEventListener('focusin', () => options.onPrefetch?.(row.id));
    tr.addEventListener('click', (event) => {
      if (!(event.target as HTMLElement).closest('button')) options.onOpen(row.id);
    });
    return tr;
  };

  const say = (text: string, action?: { label: string; run: () => void }) => {
    message.hidden = text === '';
    messageText.textContent = text;
    messageAction.hidden = action === undefined;
    messageAction.textContent = action?.label ?? '';
    onMessageAction = action?.run ?? (() => undefined);
  };

  const skeleton = (): HTMLElement[] =>
    Array.from({ length: SKELETON_ROWS }, () => {
      const tr = el('tr', 'bug-row bug-row--skeleton');
      tr.setAttribute('aria-hidden', 'true');
      for (const column of COLUMNS) {
        const td = el('td', column.className);
        td.append(el('span', 'skeleton-bar'));
        tr.append(td);
      }
      return tr;
    });

  const draw = () => {
    for (const { column, cell } of headCells) {
      cell.setAttribute('aria-sort', column.key === sortKey ? (sortDir === 1 ? 'ascending' : 'descending') : 'none');
    }
    scopeBar.setCounts({
      all: rows.length,
      progress: rows.filter((r) => inScope(r, 'progress')).length,
      backlog: rows.filter((r) => inScope(r, 'backlog')).length,
      done: rows.filter((r) => inScope(r, 'done')).length,
    });
    const matching = rows.filter(matches).sort(compare);
    const fit = FIT.matches;
    if (fit) page = Math.min(page, Math.max(0, Math.ceil(matching.length / size) - 1));
    const visible = fit ? matching.slice(page * size, page * size + size) : matching.slice(0, shown);
    count.textContent = `${integer.format(matching.length)} of ${integer.format(rows.length)} bugs`;
    body.replaceChildren(...visible.map(rowNode));
    options.onVisible?.(visible.slice(0, 8).map((r) => r.id));
    if (matching.length > 0) say('');
    else if (query) {
      say('No bug matches this search.', {
        label: 'Clear search',
        run: () => {
          input.value = '';
          query = '';
          draw();
          input.focus();
        },
      });
    } else say(rows.length === 0 ? 'No bugs match these filters.' : 'No bugs in this status.');
    foot.replaceChildren();
    if (fit && matching.length > size) {
      const prev = button('more', 'Previous', () => { page--; draw(); });
      prev.disabled = page === 0;
      const next = button('more', 'Next', () => { page++; draw(); });
      next.disabled = (page + 1) * size >= matching.length;
      foot.append(prev, el('span', 'pager-text', `${integer.format(page * size + 1)}–${integer.format(page * size + visible.length)} of ${integer.format(matching.length)}`), next);
    } else if (!fit && matching.length > visible.length) {
      foot.append(button('more', `Show ${Math.min(PAGE, matching.length - visible.length)} more`, () => {
        shown += PAGE;
        draw();
      }));
    }
    element.classList.remove('is-loading', 'is-failed');
  };

  // Rows that fit the region: its height less the header row, in whole rows.
  const measure = () => {
    if (!FIT.matches) return;
    const next = Math.max(3, Math.floor((wrap.clientHeight - 40) / ROW_H));
    if (next !== size) {
      size = next;
      draw();
    }
  };
  new ResizeObserver(measure).observe(wrap);
  FIT.addEventListener('change', () => { measure(); draw(); });

  return {
    element,
    setRows(next) {
      rows = [...next];
      shown = PAGE;
      page = 0;
      draw();
    },
    setUsers(next) {
      users = next;
      if (rows.length) draw();
    },
    patch(id, changes) {
      rows = rows.map((row) => (row.id === id ? { ...row, ...changes } : row));
      const node = body.querySelector<HTMLElement>(`tr[data-id="${id}"]`);
      const row = rows.find((r) => r.id === id);
      if (node && row && matches(row)) node.replaceWith(rowNode(row, Number(node.style.getPropertyValue('--i') || 0)));
      else draw();
    },
    setOpen(id) {
      openId = id;
      for (const node of body.querySelectorAll<HTMLElement>('tr.bug-row')) {
        node.classList.toggle('is-open', node.dataset.id === String(id));
      }
    },
    loading() {
      element.classList.add('is-loading');
      if (rows.length === 0) {
        body.replaceChildren(...skeleton());
        say('');
      }
    },
    fail(text, retry) {
      element.classList.remove('is-loading');
      element.classList.add('is-failed');
      body.replaceChildren();
      foot.replaceChildren();
      say(text, retry ? { label: 'Retry', run: retry } : undefined);
    },
  };
};
