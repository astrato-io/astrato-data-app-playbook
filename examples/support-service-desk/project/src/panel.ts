/**
 * The bug panel: a drawer on the native `<dialog>` (modal, so the page behind is inert, focus stays
 * inside, Escape closes it) with the editable fields, then the comments and the history.
 *
 * Nothing on screen is believed until the warehouse confirms it. A control is disabled while its
 * save is in flight; a failed save puts the control back and the banner says why; a confirmed save
 * re-reads the bug, its history and its comments, so what the panel shows afterwards is what the
 * warehouse holds (including the rows a status change adds on its own, such as Resolved By). When the
 * runtime has no write routes (a published App, or `astrato dev` older than 0.1.1) the fields are
 * read-only and the banner says how to switch saving on.
 */

import { DONE, priorityOf, RULES, STATUSES } from './config';
import type { BugDetail, BugRow, CommentRow, Data, HistoryRow, User } from './data';
import { confetti, reducedMotion } from './motion';
import { WRITES_OFF_MESSAGE, WritesUnavailableError, type BugStore } from './store';
import { avatar, button, el, fullDate, icon, priorityPicker, reasonOf, segmented, statusPill } from './ui';

export interface PanelDeps {
  readonly data: Data;
  readonly store: BugStore;
  users(): ReadonlyMap<string, User>;
  /** Who is making changes; empty until the reader has chosen. */
  actor(): string;
  /** One row of the table changed. */
  onChanged(id: number, changes: Partial<BugRow>): void;
  /** Something that feeds the headline numbers changed. */
  onSaved(): void;
  /** The panel opened for a bug, or closed (`undefined`). */
  onOpened(id: number | undefined): void;
}

export interface BugPanel {
  readonly element: HTMLElement;
  open(id: number, opener?: HTMLElement): Promise<void>;
  /** Starts loading a bug's fields, history and comments so that opening it has nothing left to wait for. */
  prefetch(id: number): void;
  /** Hands over a bug that is already loaded, with its history and comments, unless the panel has a copy. */
  preload(bug: BugDetail, history: HistoryRow[], comments: CommentRow[]): void;
  close(): void;
}

const toRow = (bug: BugDetail): BugRow => ({
  id: bug.id,
  title: bug.title,
  status: bug.status,
  priority: bug.priority,
  assignee: bug.assignee,
  reporter: bug.reporter,
  updatedBy: bug.updatedBy,
  updatedAt: bug.updatedAt,
  createdAt: bug.createdAt,
  resolvedAt: bug.resolvedAt,
});

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement;

export const createPanel = (deps: PanelDeps): BugPanel => {
  const panel = el('dialog', 'drawer');
  panel.tabIndex = -1;
  let run = 0;

  const cache = new Map<number, { at: number; load: Promise<[BugDetail | undefined, HistoryRow[], CommentRow[]]> }>();
  const fetchAll = (id: number) => {
    const load = Promise.all([deps.data.bug(id), deps.data.history(id), deps.data.comments(id)]);
    cache.set(id, { at: Date.now(), load });
    // A failed prefetch is forgotten, so opening the bug asks again and shows the error.
    load.catch(() => cache.delete(id));
    return load;
  };

  const close = () => {
    panel.classList.remove('is-in');
    const finish = () => {
      if (panel.open) panel.close();
    };
    if (reducedMotion()) finish();
    else window.setTimeout(finish, 260);
  };
  // Escape closes with the slide-out instead of vanishing.
  panel.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  // A click on the blurred page beside the drawer closes it. Clicks on the backdrop land on the dialog
  // itself, so a position outside its box tells them from clicks on its own padding.
  panel.addEventListener('click', (event) => {
    if (event.target !== panel) return;
    const box = panel.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    if (outside) close();
  });
  panel.addEventListener('close', () => {
    run++;
    panel.classList.remove('is-in');
    deps.onOpened(undefined);
  });

  const name = (email: string): string => deps.users().get(email)?.name || email || 'Nobody';

  /** Values in the history are stored as text: priorities as ids, people as emails. */
  const shownValue = (property: string, value: string): string => {
    if (property === 'Priority') return priorityOf(Number(value))?.name ?? value;
    if (property === 'Assignee' || property === 'Reporter' || property === 'Resolved By') return value && value !== 'None' ? name(value) : 'None';
    return value;
  };

  const render = (bug: BugDetail, mine: number, past: HistoryRow[], talk: CommentRow[]) => {
    let current = bug;
    let pending = false;
    const readOnly = !deps.store.enabled;
    const controls: Control[] = [];
    const track = <T extends Control>(control: T): T => {
      controls.push(control);
      return control;
    };

    const banner = el('p', 'banner');
    banner.setAttribute('role', 'status');
    banner.hidden = true;
    const say = (text: string, tone: 'warn' | 'ok' | 'busy' = 'warn') => {
      banner.hidden = text === '';
      banner.textContent = text;
      banner.dataset.tone = tone;
    };
    if (readOnly) say(WRITES_OFF_MESSAGE);

    const setBusy = (busy: boolean) => {
      pending = busy;
      panel.setAttribute('aria-busy', String(busy));
      for (const control of controls) control.disabled = busy || readOnly;
      priorities.setDisabled(busy || readOnly);
    };

    // Header
    const header = el('header', 'panel-head');
    const heading = el('div', 'panel-title');
    const titleText = el('h2', '', `Bug ${bug.id}`);
    titleText.tabIndex = -1;
    heading.append(icon('bug', 'glyph glyph--lg'), titleText);
    const pill = el('span', 'panel-status');
    pill.append(statusPill(bug.status));
    heading.append(pill);
    const closeButton = button('icon-button', '', close);
    closeButton.setAttribute('aria-label', 'Close');
    closeButton.append(icon('close'));
    header.append(heading, closeButton);
    panel.setAttribute('aria-label', `Bug ${bug.id}`);

    const setStatusPill = (status: string) => pill.replaceChildren(statusPill(status));

    // Text fields
    const field = (label: string, control: HTMLElement): HTMLElement => {
      const wrap = el('label', 'field');
      wrap.append(el('span', 'field-label', label), control);
      return wrap;
    };

    const title = track(el('input', 'input'));
    title.value = bug.title;
    title.maxLength = RULES.titleMax;
    title.addEventListener('change', () => {
      const value = title.value.trim();
      const before = current.title;
      if (!value || value === before) {
        title.value = before;
        return;
      }
      void save(
        (actor) => deps.store.update(bug.id, actor, 'Title', value),
        () => (title.value = before),
      );
    });

    const description = track(el('textarea', 'input textarea'));
    description.value = bug.description;
    description.rows = 8;
    description.addEventListener('change', () => {
      const value = description.value;
      const before = current.description;
      if (value === before) return;
      void save(
        (actor) => deps.store.update(bug.id, actor, 'Description', value),
        () => (description.value = before),
      );
    });

    // Selects
    const fill = (node: HTMLSelectElement, values: readonly [string, string][], value: string) => {
      const all = values.some(([v]) => v === value) ? values : [...values, [value, name(value)] as [string, string]];
      node.replaceChildren(...all.map(([v, text]) => new Option(text, v)));
      node.value = value;
    };
    const select = (values: readonly [string, string][], value: string): HTMLSelectElement => {
      const node = track(el('select', 'input'));
      fill(node, values, value);
      return node;
    };
    const people = (): [string, string][] =>
      [...deps.users().values()].sort((a, b) => a.name.localeCompare(b.name)).map((u) => [u.email, u.name || u.email]);

    const status = select(STATUSES.map((s) => [s, s]), bug.status);
    status.addEventListener('change', () => {
      const value = status.value;
      const before = current.status;
      void save(
        (actor) => deps.store.setStatus(bug.id, actor, value),
        () => (status.value = before),
        () => {
          if (value === DONE) confetti(status);
        },
      );
    });

    const resolve = track(button('link-button', 'Resolve bug', () => {
      const before = current.status;
      if (before === DONE) return;
      status.value = DONE;
      void save(
        (actor) => deps.store.setStatus(bug.id, actor, DONE),
        () => (status.value = before),
        () => confetti(resolve),
      );
    }));
    resolve.hidden = bug.status === DONE;

    const assigneeOptions = (): [string, string][] => [['', 'Unassigned'], ...people()];
    const assignee = select(assigneeOptions(), bug.assignee);
    const assign = (to: string) => {
      const before = current.assignee;
      if (to === before) return;
      assignee.value = to;
      void save(
        (actor) => deps.store.update(bug.id, actor, 'Assignee', to || null),
        () => (assignee.value = before),
      );
    };
    assignee.addEventListener('change', () => assign(assignee.value));
    const assignMe = track(button('link-button', 'Assign to me', () => {
      if (!deps.actor()) say('Choose who you are (top right, "Acting as") first.');
      else assign(deps.actor());
    }));

    const reporter = select(people(), bug.reporter);
    reporter.addEventListener('change', () => {
      const value = reporter.value;
      const before = current.reporter;
      void save(
        (actor) => deps.store.update(bug.id, actor, 'Reporter', value),
        () => (reporter.value = before),
      );
    });

    const points = track(el('input', 'input'));
    points.type = 'number';
    points.min = '0';
    points.max = String(RULES.pointsMax);
    points.step = '1';
    points.placeholder = 'Estimate story points';
    points.value = bug.storyPoints === undefined ? '' : String(bug.storyPoints);
    const pointsText = (value: number | undefined) => (value === undefined ? '' : String(value));
    points.addEventListener('change', () => {
      const before = current.storyPoints;
      const typed = points.value.trim();
      const value = typed === '' ? undefined : Number(typed);
      if (value === before) return;
      if (value !== undefined && (!Number.isInteger(value) || value < 0 || value > RULES.pointsMax)) {
        points.value = pointsText(before);
        say(`Story points must be a whole number from 0 to ${RULES.pointsMax}.`);
        return;
      }
      void save(
        (actor) => deps.store.update(bug.id, actor, 'Story Points', value === undefined ? null : String(value)),
        () => (points.value = pointsText(before)),
      );
    });

    // Priority
    const priorities = priorityPicker('Priority', bug.priority, (id) => {
      const before = current.priority;
      if (before === id) return;
      priorities.set(id);
      void save(
        (actor) => deps.store.update(bug.id, actor, 'Priority', String(id)),
        () => priorities.set(before),
      );
    });

    const side = el('div', 'panel-side');
    const statusField = field('Status', status);
    statusField.append(resolve);
    const assigneeField = field('Assignee', assignee);
    assigneeField.append(assignMe);
    const priorityField = el('div', 'field');
    priorityField.append(el('span', 'field-label', 'Priority'), priorities.element);
    side.append(statusField, priorityField, field('Story points', points), assigneeField, field('Reporter', reporter));

    const main = el('div', 'panel-main');
    const descriptionField = field('Description', description);
    descriptionField.classList.add('field--fill');
    main.append(field('Title', title), descriptionField);
    const meta = el('p', 'meta');
    const metaText = (b: BugDetail) =>
      `Raised ${fullDate(b.createdAt)} by ${name(b.createdBy)}${b.updatedAt ? `\nUpdated ${fullDate(b.updatedAt)} by ${name(b.updatedBy)}` : ''}`;
    meta.textContent = metaText(bug);
    main.append(meta);

    const fields = el('div', 'panel-fields');
    fields.append(main, side);

    // Activity
    const activity = el('section', 'activity');
    const activityHead = el('div', 'activity-head');
    activityHead.append(el('h3', '', 'Discover what has happened'));
    const list = el('div', 'activity-body');

    const composer = el('form', 'composer');
    const box = track(el('input', 'input'));
    box.placeholder = 'Add comment';
    box.maxLength = 2000;
    box.setAttribute('aria-label', 'Add comment');
    const add = track(el('button', 'primary', 'Add'));
    add.type = 'submit';
    composer.append(box, add);
    composer.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = box.value.trim();
      if (!text) return;
      void save(
        (actor) => deps.store.comment(bug.id, actor, text),
        () => undefined,
        () => (box.value = ''),
      );
    });

    let comments = talk;
    let history = past;

    const commentList = el('ul', 'feed');
    const drawComments = () => {
      commentList.replaceChildren(
        ...(comments.length === 0
          ? [el('li', 'empty', 'No comments yet.')]
          : comments.map((c, index) => {
              const item = el('li', 'feed-item');
              item.style.setProperty('--i', String(Math.min(index, 8)));
              const body = el('div', 'feed-body');
              const head = el('p', 'feed-head');
              head.append(el('strong', '', name(c.by)), el('time', 'feed-time', fullDate(c.at)));
              body.append(head, el('p', 'feed-text', c.text));
              item.append(avatar(deps.users().get(c.by), c.by, 'md'), body);
              return item;
            })),
      );
    };

    const historyList = el('ul', 'feed feed--history');
    const drawHistory = () => {
      historyList.replaceChildren(
        ...(history.length === 0
          ? [el('li', 'empty', 'No history yet.')]
          : history.map((h, index) => {
              const item = el('li', 'feed-item');
              item.style.setProperty('--i', String(Math.min(index, 8)));
              const body = el('div', 'feed-body');
              const head = el('p', 'feed-head');
              head.append(el('strong', '', name(h.by)), document.createTextNode(` ${h.message} `), el('strong', 'prop', h.property));
              const time = el('time', 'feed-time', fullDate(h.at));
              body.append(head);
              if (h.previous || h.current) {
                const change = el('p', 'feed-change');
                change.append(
                  el('span', 'from', shownValue(h.property, h.previous) || 'None'),
                  el('span', 'arrow', '⇒'),
                  el('span', 'to', shownValue(h.property, h.current) || 'None'),
                );
                body.append(change);
              }
              body.append(time);
              item.append(avatar(deps.users().get(h.by), h.by, 'md'), body);
              return item;
            })),
      );
    };

    type Tab = 'comments' | 'history';
    const showTab = (tab: Tab) => {
      composer.hidden = tab !== 'comments';
      list.replaceChildren(...(tab === 'comments' ? [composer, commentList] : [historyList]));
    };
    activityHead.append(
      segmented<Tab>(
        'Activity',
        [
          { id: 'comments', label: 'Comments' },
          { id: 'history', label: 'History' },
        ],
        'comments',
        showTab,
      ).element,
    );
    activity.append(activityHead, list);

    /** Puts what the warehouse holds into every control, except the one being typed in. */
    const sync = (fresh: BugDetail) => {
      current = fresh;
      const active = document.activeElement;
      if (active !== title) title.value = fresh.title;
      if (active !== description) description.value = fresh.description;
      fill(status, STATUSES.map((s) => [s, s]), fresh.status);
      setStatusPill(fresh.status);
      fill(assignee, assigneeOptions(), fresh.assignee);
      fill(reporter, people(), fresh.reporter);
      if (active !== points) points.value = pointsText(fresh.storyPoints);
      priorities.set(fresh.priority);
      resolve.hidden = fresh.status === DONE;
      meta.textContent = metaText(fresh);
    };

    const reload = async (note: string) => {
      try {
        const [fresh, past, talk] = await Promise.all([deps.data.bug(bug.id), deps.data.history(bug.id), deps.data.comments(bug.id)]);
        if (mine !== run) return;
        cache.set(bug.id, { at: Date.now(), load: Promise.resolve([fresh, past, talk] as [BugDetail | undefined, HistoryRow[], CommentRow[]]) });
        history = past;
        comments = talk;
        drawHistory();
        drawComments();
        if (fresh) {
          sync(fresh);
          deps.onChanged(bug.id, toRow(fresh));
        }
        // A confirmed save needs no message: the control already shows the stored value.
        say('');
        deps.onSaved();
      } catch (error) {
        if (mine !== run) return;
        say(`${note.replace(/\.$/, '')}, but the panel could not be refreshed: ${reasonOf(error)}`);
      }
    };

    /** Runs one write; `revert` puts the control back if it fails, `after` runs once it is confirmed. */
    const save = async (write: (actor: string) => Promise<void>, revert: () => void, after?: () => void): Promise<boolean> => {
      if (pending) {
        revert();
        return false;
      }
      const actor = deps.actor();
      if (!actor) {
        revert();
        say('Choose who you are (top right, "Acting as") before changing a bug.');
        return false;
      }
      setBusy(true);
      // No "Saving…" message: the controls are disabled until the warehouse answers.
      say('');
      try {
        await write(actor);
      } catch (error) {
        setBusy(false);
        revert();
        if (mine === run) say(error instanceof WritesUnavailableError ? WRITES_OFF_MESSAGE : `Could not save: ${reasonOf(error)}`);
        return false;
      }
      setBusy(false);
      cache.delete(bug.id);
      after?.();
      await reload('Saved.');
      return true;
    };

    panel.replaceChildren(header, banner, fields, activity);
    setBusy(false);
    drawComments();
    drawHistory();
    showTab('comments');
    // The skeleton's close button is gone; keep focus inside the dialog.
    if (!panel.contains(document.activeElement)) titleText.focus();
    return {
      /** A newer copy arrived while the panel was open: show it, unless a save is in flight. */
      update(fresh: BugDetail, newHistory: HistoryRow[], newComments: CommentRow[]) {
        if (pending || mine !== run) return;
        history = newHistory;
        comments = newComments;
        drawHistory();
        drawComments();
        sync(fresh);
      },
    };
  };

  const skeleton = (id: number) => {
    panel.setAttribute('aria-label', `Bug ${id}`);
    panel.removeAttribute('aria-busy');
    const header = el('header', 'panel-head');
    const heading = el('div', 'panel-title');
    heading.append(icon('bug', 'glyph glyph--lg'), el('h2', '', `Bug ${id}`));
    const closeButton = button('icon-button', '', close);
    closeButton.setAttribute('aria-label', 'Close');
    closeButton.append(icon('close'));
    header.append(heading, closeButton);
    const loading = el('div', 'panel-loading');
    loading.setAttribute('role', 'status');
    loading.append(el('span', 'spinner'), el('span', '', `Loading bug ${id}…`));
    panel.replaceChildren(header, loading);
  };

  return {
    element: panel,
    close,
    preload(bug, past, talk) {
      if (!cache.has(bug.id)) cache.set(bug.id, { at: Date.now(), load: Promise.resolve([bug, past, talk] as [BugDetail | undefined, HistoryRow[], CommentRow[]]) });
    },
    prefetch(id) {
      if (!cache.has(id)) void fetchAll(id).catch(() => undefined);
    },
    async open(id) {
      const mine = ++run;
      // With a copy already loaded the form is drawn before the next paint, so no placeholder is needed.
      if (!cache.has(id)) skeleton(id);
      if (!panel.open) panel.showModal();
      deps.onOpened(id);
      requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.add('is-in')));
      window.setTimeout(() => panel.classList.add('is-in'), 120);
      // Show the last loaded copy at once, then load the bug again and change the form only if it differs.
      const hit = cache.get(id);
      try {
        const first = await (hit ? hit.load : fetchAll(id));
        if (mine !== run) return;
        const [bug, past, talk] = first;
        if (!bug) throw new Error(`Bug ${id} was not found.`);
        const view = render(bug, mine, past, talk);
        if (hit) {
          const latest = await fetchAll(id).catch(() => undefined);
          if (mine !== run || !latest || !latest[0]) return;
          if (JSON.stringify(latest) !== JSON.stringify(first)) view.update(latest[0], latest[1], latest[2]);
        }
      } catch (error) {
        if (mine !== run) return;
        console.error('Bug panel failed', error);
        const failure = el('p', 'banner', `Could not load bug ${id}: ${reasonOf(error)}`);
        failure.dataset.tone = 'warn';
        panel.querySelector('.panel-loading')?.replaceWith(failure);
      }
    },
  };
};
