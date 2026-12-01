/**
 * The "New bug" form, a medium dialog. It carries the checks the original workbook made before it
 * let a bug be created (a title and a description of at least ten characters that are not the same
 * text, a priority) and shows the first unmet one as a hint under the form once the reader has
 * started, instead of a banner that appears and disappears. A new bug always starts in Backlog:
 * the workbook refused to create one that was Done or Discontinued.
 *
 * Saving calls `SP_CREATE_BUG`, which writes the creation event and every initial value in one
 * transaction with the id from the warehouse's sequence; the form never invents an id.
 */

import { RULES } from './config';
import type { User } from './data';
import { openModal } from './modal';
import { WRITES_OFF_MESSAGE, WritesUnavailableError, type BugStore } from './store';
import { button, el, priorityPicker, reasonOf } from './ui';

export interface CreateBugDeps {
  readonly store: BugStore;
  users(): ReadonlyMap<string, User>;
  actor(): string;
  onCreated(id: number): void;
}

let formCount = 0;

export const openCreateBug = (deps: CreateBugDeps): void => {
  const modal = openModal('New bug', 'm');
  const form = el('form', 'form');
  form.id = `new-bug-form-${++formCount}`;
  form.noValidate = true;

  const field = (label: string, control: HTMLElement): HTMLElement => {
    const wrap = el('label', 'field');
    wrap.append(el('span', 'field-label', label), control);
    return wrap;
  };

  const title = el('input', 'input');
  title.maxLength = RULES.titleMax;
  title.placeholder = 'What is wrong, in a sentence';
  title.autocomplete = 'off';

  const description = el('textarea', 'input textarea');
  description.rows = 6;
  description.placeholder = 'Steps to reproduce, what you expected and what happened';

  let priority: number | undefined;
  const priorities = priorityPicker('Priority', undefined, (id) => {
    priority = id;
    priorities.set(id);
    touch();
  });
  const priorityField = el('div', 'field');
  priorityField.append(el('span', 'field-label', 'Priority'), priorities.element);

  const points = el('input', 'input');
  points.type = 'number';
  points.min = '0';
  points.max = String(RULES.pointsMax);
  points.step = '1';
  points.placeholder = 'Optional';

  const people = [...deps.users().values()].sort((a, b) => a.name.localeCompare(b.name));
  const reporter = el('select', 'input');
  reporter.replaceChildren(...people.map((u) => new Option(u.name || u.email, u.email)));
  if (deps.actor()) reporter.value = deps.actor();
  const assignee = el('select', 'input');
  assignee.replaceChildren(new Option('Unassigned', ''), ...people.map((u) => new Option(u.name || u.email, u.email)));

  const hint = el('p', 'form-hint');
  hint.setAttribute('role', 'status');

  const row = el('div', 'form-row');
  row.append(field('Story points', points), field('Reporter', reporter), field('Assignee', assignee));
  form.append(field('Title', title), field('Description', description), priorityField, row, hint);
  modal.body.append(form);

  const cancel = button('ghost', 'Cancel', modal.close);
  const submit = el('button', 'primary', 'Create bug');
  submit.type = 'submit';
  submit.setAttribute('form', form.id);
  modal.actions.append(cancel, submit);

  const problem = (): string => {
    if (!deps.actor()) return 'Choose who you are (top right, "Acting as") before creating a bug.';
    const t = title.value.trim();
    const d = description.value.trim();
    if (t.length < RULES.titleMin) return `The title is too short: at least ${RULES.titleMin} characters.`;
    if (d.length < RULES.descriptionMin) return `The description is too short: at least ${RULES.descriptionMin} characters.`;
    if (d === t) return "The description and the title can't be the same.";
    if (priority === undefined) return 'Choose a priority.';
    const typed = points.value.trim();
    if (typed !== '') {
      const value = Number(typed);
      if (!Number.isInteger(value) || value < 0 || value > RULES.pointsMax) return `Story points must be a whole number from 0 to ${RULES.pointsMax}.`;
    }
    return '';
  };

  let started = false;
  let busy = false;
  const refresh = () => {
    const issue = problem();
    submit.disabled = busy || issue !== '';
    if (busy) return;
    hint.dataset.tone = started && issue ? 'warn' : '';
    hint.textContent = started ? issue : `A title and a description of at least ${RULES.titleMin} characters, and a priority. New bugs start in Backlog.`;
  };
  function touch() {
    started = true;
    refresh();
  }
  for (const control of [title, description, points]) control.addEventListener('input', touch);
  for (const control of [reporter, assignee]) control.addEventListener('change', touch);
  refresh();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    started = true;
    if (problem()) {
      refresh();
      return;
    }
    busy = true;
    submit.disabled = true;
    cancel.disabled = true;
    hint.dataset.tone = 'busy';
    hint.textContent = 'Creating…';
    const typed = points.value.trim();
    deps.store
      .create(deps.actor(), {
        title: title.value.trim(),
        description: description.value.trim(),
        priority: priority!,
        reporter: reporter.value,
        assignee: assignee.value,
        storyPoints: typed === '' ? undefined : Number(typed),
      })
      .then(
        (id) => {
          modal.close();
          deps.onCreated(id);
        },
        (error: unknown) => {
          busy = false;
          cancel.disabled = false;
          refresh();
          hint.dataset.tone = 'warn';
          hint.textContent = error instanceof WritesUnavailableError ? WRITES_OFF_MESSAGE : `The bug was not created: ${reasonOf(error)}`;
        },
      );
  });

  title.focus();
};
