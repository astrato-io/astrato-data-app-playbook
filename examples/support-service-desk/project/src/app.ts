/**
 * The page. It builds the shell at once (a sticky header with a scope line and the page controls, a
 * filter bar, the headline cards, the table and the side cards), loads the people the layer knows
 * (every avatar needs them), then runs one refresh whenever the applied filters change: headline
 * numbers, the table and the three side cards, each painting as soon as its own query answers.
 *
 * The headline numbers and the table are the page-level query: if they fail, one message covers the
 * board (with the request ID and a Retry); each side card reports its own failure. Writes go through
 * `store.ts`; this file only decides what a confirmed write refreshes.
 */

import { openCreateBug } from './create';
import { Data, type BugDetail, type BugRow, type Kpis, type CommentRow, type HistoryRow, type User } from './data';
import type { Catalog } from './fields';
import { createFilters } from './filters';
import { createActive, createDaysToDone, createTopReporters } from './insights';
import { createHeadlineCards } from './kpis';
import { openModal } from './modal';
import { classify, createOfflineStrip, createPageState } from './page-state';
import { createPanel } from './panel';
import { openAddPerson } from './people';
import type { AstratoApp } from './runtime';
import { DONE } from './config';
import { createStore, WRITES_OFF_MESSAGE } from './store';
import { createBugTable } from './table';
import { createThemeToggle } from './theme';
import { mountToasts, toast } from './toast';
import { button, el, icon, integer, reasonOf } from './ui';

const ACTOR_KEY = 'bug-reporter.actor';
const ADD_PERSON = '__add-person__';

const readActor = (): string => {
  try {
    return localStorage.getItem(ACTOR_KEY) ?? '';
  } catch {
    return '';
  }
};

const writeActor = (email: string): void => {
  try {
    localStorage.setItem(ACTOR_KEY, email);
  } catch {
    // The choice lasts until the page closes.
  }
};

/** `#bug-3814` opens that bug's panel, so a bug can be linked to and survives a reload. */
const bugFromHash = (): number | undefined => {
  const match = /^#bug-(\d+)$/.exec(location.hash);
  return match ? Number(match[1]) : undefined;
};

const explainReadOnly = (): void => {
  const modal = openModal('Why saving is off', 'm');
  const text = el('div', 'prose');
  text.append(
    el('p', '', WRITES_OFF_MESSAGE),
    el('p', '', 'Saving works when all of this is true:'),
  );
  const list = el('ul', 'checks');
  for (const item of [
    'The app runs under `astrato dev` from CLI 0.1.3 or later with @astrato-io/app-runtime 0.5.0 (or as a private publication). A public publication cannot run workflows: anonymous viewers are refused.',
    'You are signed in with the scopes that CLI asks for, including data:action. If it says "Not authenticated" after an upgrade, run `astrato login --force` again.',
    'The semantic layer has the Business Workflows (Update bug property, Set bug status, Add bug comment, Create bug, Add person) and its writeback mode is dataActions.',
  ]) {
    list.append(el('li', '', item));
  }
  text.append(list);
  modal.body.append(text);
  modal.actions.append(button('primary', 'Close', modal.close));
};

export const runApp = async (app: AstratoApp, catalog: Catalog): Promise<void> => {
  mountToasts();
  const data = new Data(app, catalog);
  const store = createStore(app);

  let users: ReadonlyMap<string, User> = new Map();
  let actor = readActor();
  let total = 0;
  const getUsers = () => users;

  const filters = createFilters(app, catalog);
  const headline = createHeadlineCards();
  const days = createDaysToDone(data);
  const reporters = createTopReporters(data, getUsers);
  const active = createActive(data, getUsers);

  // The table and the panel refer to each other: a row opens the panel, a saved change patches the row.
  let refreshNumbers: () => void = () => undefined;
  // The week cards are a rolling window anchored on the latest date in the data (the data can end
  // before today, which would leave a window ending today empty): the 7 days up to that date against
  // the 7 days before it.
  const WEEK = 7 * 86_400_000;
  const DAY = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' });
  let rowsNow: readonly BugRow[] = [];
  let anchor = 0;
  const windowed = (base: Kpis): Kpis => {
    const within = (ms: number, from: number, to: number) => ms > from && ms <= to;
    let raisedWeek = 0, raisedPrev = 0, resolvedWeek = 0, resolvedPrev = 0;
    for (const bug of rowsNow) {
      if (within(bug.createdAt, anchor - WEEK, anchor)) raisedWeek++;
      else if (within(bug.createdAt, anchor - 2 * WEEK, anchor - WEEK)) raisedPrev++;
      if (bug.status === DONE && bug.resolvedAt > 0) {
        if (within(bug.resolvedAt, anchor - WEEK, anchor)) resolvedWeek++;
        else if (within(bug.resolvedAt, anchor - 2 * WEEK, anchor - WEEK)) resolvedPrev++;
      }
    }
    return { ...base, raisedWeek, raisedPrev, resolvedWeek, resolvedPrev };
  };
  const trends = () => {
    const counts = (when: (bug: BugRow) => number | undefined) =>
      Array.from({ length: 12 }, (_, i) => {
        const to = anchor - (11 - i) * WEEK;
        return rowsNow.filter((bug) => {
          const at = when(bug);
          return at !== undefined && at > to - WEEK && at <= to;
        }).length;
      });
    const labels = Array.from({ length: 12 }, (_, i) => `Week to ${DAY.format(anchor - (11 - i) * WEEK)}`);
    headline.setTrends(
      { counts: counts((bug) => bug.createdAt), labels },
      { counts: counts((bug) => (bug.status === DONE && bug.resolvedAt > 0 ? bug.resolvedAt : undefined)), labels },
    );
  };
  const setWindow = (rows: readonly BugRow[]) => {
    rowsNow = rows;
    for (const bug of rows) anchor = Math.max(anchor, bug.createdAt, bug.resolvedAt);
    if (anchor > 0) {
      headline.setPeriod(`7 days to ${DAY.format(anchor)}, against the 7 before`);
      trends();
    }
  };

  const panel = createPanel({
    data,
    store,
    users: getUsers,
    actor: () => actor,
    onChanged: (id, changes) => {
      rowsNow = rowsNow.map((row) => (row.id === id ? { ...row, ...changes } : row));
      table.patch(id, changes);
    },
    onSaved: () => refreshNumbers(),
    onOpened: (id) => {
      table.setOpen(id);
      const base = `${location.pathname}${location.search}`;
      history.replaceState(null, '', id === undefined ? base : `${base}#bug-${id}`);
    },
  });
  const table = createBugTable({
    onPrefetch: (id) => panel.prefetch(id),
    onOpen: (id) => void panel.open(id, document.activeElement instanceof HTMLElement ? document.activeElement : undefined),
  });

  // Header: brand, the scope line, then the page controls.
  const top = el('div', 'app-top');
  const header = el('header', 'app-header');
  const title = el('div', 'app-header__title');
  const mark = el('span', 'brand-mark');
  mark.append(icon('bug', 'glyph glyph--lg'));
  const heading = el('div', 'app-header__heading');
  const scope = el('p', 'app-header__scope', 'Loading bugs…');
  scope.setAttribute('aria-live', 'polite');
  heading.append(el('h1', '', 'Bug Reporter'), scope);
  title.append(mark, heading);

  const who = el('label', 'who-picker');
  const whoSelect = el('select', 'input');
  whoSelect.setAttribute('aria-label', 'Acting as');
  who.append(el('span', 'who-label', 'Acting as'), whoSelect);

  const newBug = el('button', 'primary new-bug');
  newBug.type = 'button';
  newBug.append(icon('plus'), el('span', 'control__label', 'New bug'));

  const readOnly = button('chip-readonly', '', explainReadOnly);
  readOnly.append(icon('lock'), el('span', 'control__label', 'Read-only'));
  readOnly.title = 'Saving is off. Select for how to switch it on.';
  readOnly.hidden = store.enabled;
  newBug.disabled = !store.enabled;
  newBug.title = store.enabled ? 'Create a bug' : 'Saving is off, so a bug cannot be created.';

  const theme = button('icon-button theme-toggle', '', () => undefined);
  theme.setAttribute('aria-label', 'Dark mode');
  theme.title = 'Switch between light and dark';
  theme.append(icon('moon', 'glyph glyph--moon'), icon('sun', 'glyph glyph--sun'));
  createThemeToggle(theme);

  const tools = el('div', 'app-header__controls');
  tools.append(who, readOnly, newBug, theme);
  header.append(title, tools);
  top.append(header, filters.element);

  // Board: the headline cards, then the table beside the side cards.
  const kpis = el('section', 'kpis');
  kpis.setAttribute('aria-label', 'Headline numbers');
  kpis.append(...headline.elements);
  const side = el('div', 'side');
  side.append(days.element, reporters.element, active.element);
  const mainCol = el('div', 'main-col');
  mainCol.append(kpis, table.element);
  const board = el('div', 'board');
  board.append(mainCol, side);

  const pageState = createPageState(board);
  const main = el('main', 'app-main');
  main.id = 'main';
  main.tabIndex = -1;
  main.append(board, pageState.element);

  const root = document.getElementById('app')!;
  root.replaceChildren(top, main, panel.element, createOfflineStrip());
  // The filter bar mounts once its row is in the page. It is the page's only filter control.
  void filters.mount().catch((error: unknown) => {
    console.error('Could not mount the filter bar', error);
    toast(`The filters could not be loaded. ${reasonOf(error)}`, 'error');
  });
  [...board.querySelectorAll('.card')].forEach((card, index) => {
    card.classList.add('rise');
    (card as HTMLElement).style.setProperty('--i', String(index));
  });

  // The people and who is acting.
  const setActor = (email: string) => {
    actor = email;
    writeActor(actor);
    whoSelect.value = actor;
  };
  const fillWho = () => {
    const list = [...users.values()].sort((a, b) => a.name.localeCompare(b.name));
    whoSelect.replaceChildren(
      new Option('Choose who you are…', ''),
      ...list.map((u) => new Option(u.name || u.email, u.email)),
      ...(store.enabled ? [new Option('＋ Add a person…', ADD_PERSON)] : []),
    );
    whoSelect.value = users.has(actor) ? actor : '';
  };
  const loadUsers = async () => {
    const list = await data.users();
    users = new Map(list.map((user) => [user.email, user]));
    filters.setUsers([...users.values()]);
    table.setUsers(users);
    fillWho();
  };

  whoSelect.addEventListener('change', () => {
    if (whoSelect.value === ADD_PERSON) {
      whoSelect.value = actor;
      addPerson();
      return;
    }
    setActor(whoSelect.value);
  });

  const addPerson = () =>
    openAddPerson({
      store,
      users: getUsers,
      actor: () => actor,
      onAdded: (email) => {
        void loadUsers()
          .then(() => {
            if (users.has(email)) setActor(email);
            toast(`${users.get(email)?.name ?? email} was added. You are now acting as them.`);
          })
          .catch((error: unknown) => toast(`The person was stored, but the list could not be reloaded: ${reasonOf(error)}`, 'error'));
      },
    });

  newBug.addEventListener('click', () =>
    openCreateBug({
      store,
      users: getUsers,
      actor: () => actor,
      onCreated: (id) => {
        toast(`Bug ${id} was created.`);
        // The new bug is in the warehouse; load it into the table, then open it.
        void refresh().then(() => panel.open(id));
      },
    }),
  );

  // Refreshing: one run per change of the applied filters, and the newest wins.
  let latest = 0;
  const updateScope = () => {
    scope.textContent = [`${integer.format(total)} ${total === 1 ? 'bug' : 'bugs'}`, ...filters.describe()].join(' · ');
  };
  const actions = { retry: () => void refresh(), clearFilters: () => filters.clearAll() };

  // Every bug's history and comments, loaded once in the background; with the full rows from the
  // list query, any row opens its panel without waiting.
  let everything: Promise<[Map<number, HistoryRow[]>, Map<number, CommentRow[]>]> | undefined;
  const hand = (rows: readonly BugDetail[]) => {
    everything ??= Promise.all([data.allHistory(), data.allComments()]);
    everything.then(
      ([past, talk]) => {
        for (const bug of rows) panel.preload(bug, past.get(bug.id) ?? [], talk.get(bug.id) ?? []);
      },
      (error: unknown) => {
        everything = undefined;
        console.error('Could not load every bug\'s history and comments; each opens on its own instead', error);
      },
    );
  };

  const refresh = async (): Promise<void> => {
    const run = ++latest;
    const applied = filters.applied();
    document.documentElement.toggleAttribute('data-updating', true);
    headline.loading();
    table.loading();
    const pageLevel = (async () => {
      try {
        const [numbers, rows] = await Promise.all([data.kpis(applied), data.bugs(applied)]);
        if (run !== latest) return;
        total = numbers.total;
        setWindow(rows);
        headline.update(windowed(numbers), rows);
        table.setRows(rows);
        hand(rows);
        if (rows.length === 0) pageState.show({ kind: 'no-data', filtered: applied.length > 0 }, actions);
        else pageState.hide();
      } catch (error) {
        if (run !== latest) return;
        console.error('Headline and table failed', error);
        const state = classify(error);
        headline.failed(state.kind === 'unavailable' ? state.message || 'Could not load.' : 'Could not load.', undefined);
        table.fail(state.kind === 'unavailable' ? state.message || 'The bugs could not be loaded.' : 'The bugs could not be loaded.', actions.retry);
        pageState.show(state, actions);
      }
    })();
    await Promise.all([pageLevel, days.refresh(applied), reporters.refresh(applied), active.refresh(applied)]);
    if (run === latest) {
      document.documentElement.toggleAttribute('data-updating', false);
      updateScope();
    }
  };

  /** After a confirmed save in the panel: the figures that depend on it, without re-drawing the table. */
  let numbersTimer: number | undefined;
  refreshNumbers = () => {
    window.clearTimeout(numbersTimer);
    numbersTimer = window.setTimeout(() => {
      const applied = filters.applied();
      data.kpis(applied).then(
        (numbers) => {
          total = numbers.total;
          headline.updateNumbers(windowed(numbers));
          trends();
          updateScope();
        },
        (error: unknown) => console.error('Headline numbers failed', error),
      );
      void days.refresh(applied);
      void reporters.refresh(applied);
      void active.refresh(applied);
    }, 300);
  };

  try {
    await loadUsers();
  } catch (error) {
    console.error('Could not load the people list', error);
    toast(`The people list could not be loaded. Names and pictures fall back to email addresses. ${reasonOf(error)}`, 'error');
    filters.setUsers([]);
    fillWho();
  }
  // The runtime does not say who is signed in, so a first visit acts as a random person.
  if (!users.has(actor)) {
    const emails = [...users.keys()];
    if (emails.length) setActor(emails[Math.floor(Math.random() * emails.length)]!);
  }
  whoSelect.value = users.has(actor) ? actor : '';

  filters.onApplied(() => void refresh());
  await refresh();

  const linked = bugFromHash();
  if (linked !== undefined) void panel.open(linked);
  window.addEventListener('hashchange', () => {
    const id = bugFromHash();
    if (id !== undefined) void panel.open(id);
  });
};
