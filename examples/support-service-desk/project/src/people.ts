/**
 * "Add a person": one row into `Users Writeback`, which the `USERS` view reads (the newest row per
 * email wins). The original workbook did this for whoever opened it, so that they could be assigned
 * and credited; this app has no signed-in identity to read, so the reader adds a person by hand and
 * then acts as them.
 */

import type { User } from './data';
import { openModal } from './modal';
import { WRITES_OFF_MESSAGE, WritesUnavailableError, type BugStore } from './store';
import { button, el, reasonOf } from './ui';

export interface AddPersonDeps {
  readonly store: BugStore;
  users(): ReadonlyMap<string, User>;
  actor(): string;
  /** Called with the new email once it is stored. */
  onAdded(email: string): void;
}

/** The change table stores the person who made a change in a VARCHAR(50), so an email longer than that could not act. */
const EMAIL_MAX = 50;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let formCount = 0;

export const openAddPerson = (deps: AddPersonDeps): void => {
  const modal = openModal('Add a person', 's');
  const form = el('form', 'form');
  form.id = `add-person-form-${++formCount}`;
  form.noValidate = true;

  const field = (label: string, control: HTMLElement): HTMLElement => {
    const wrap = el('label', 'field');
    wrap.append(el('span', 'field-label', label), control);
    return wrap;
  };

  const email = el('input', 'input');
  email.type = 'email';
  email.maxLength = EMAIL_MAX;
  email.autocomplete = 'off';
  email.placeholder = 'name@example.com';
  const name = el('input', 'input');
  name.maxLength = 100;
  name.autocomplete = 'off';
  name.placeholder = 'Full name';
  const image = el('input', 'input');
  image.type = 'url';
  image.autocomplete = 'off';
  image.placeholder = 'https://… (optional)';
  const hint = el('p', 'form-hint');
  hint.setAttribute('role', 'status');
  form.append(field('Email', email), field('Name', name), field('Picture', image), hint);
  modal.body.append(form);

  const cancel = button('ghost', 'Cancel', modal.close);
  const submit = el('button', 'primary', 'Add person');
  submit.type = 'submit';
  submit.setAttribute('form', form.id);
  modal.actions.append(cancel, submit);

  const problem = (): string => {
    const address = email.value.trim();
    if (!EMAIL.test(address)) return 'Enter a full email address.';
    const known = [...deps.users().values()].find((u) => u.email.toLowerCase() === address.toLowerCase());
    if (known) return `${known.email} already belongs to ${known.name || 'someone'}.`;
    if (!name.value.trim()) return 'Enter a name.';
    const picture = image.value.trim();
    if (picture && !/^https:\/\//i.test(picture)) return 'A picture must be an https address.';
    return '';
  };

  let started = false;
  let busy = false;
  const refresh = () => {
    const issue = problem();
    submit.disabled = busy || issue !== '';
    if (busy) return;
    hint.dataset.tone = started && issue ? 'warn' : '';
    hint.textContent = started ? issue : 'They will appear in the assignee and reporter lists and can be chosen under "Acting as".';
  };
  for (const control of [email, name, image]) {
    control.addEventListener('input', () => {
      started = true;
      refresh();
    });
  }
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
    hint.textContent = 'Adding…';
    const address = email.value.trim();
    deps.store.addPerson(deps.actor() || address, address, name.value.trim(), image.value.trim()).then(
      () => {
        modal.close();
        deps.onAdded(address);
      },
      (error: unknown) => {
        busy = false;
        cancel.disabled = false;
        refresh();
        hint.dataset.tone = 'warn';
        hint.textContent = error instanceof WritesUnavailableError ? WRITES_OFF_MESSAGE : `The person was not added: ${reasonOf(error)}`;
      },
    );
  });

  email.focus();
};
