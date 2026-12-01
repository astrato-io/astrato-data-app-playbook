/**
 * Toasts: short notices for things the page does not otherwise show (a saved change, a created bug)
 * and errors that need the reader's attention. Two live regions exist from page load, so a toast
 * added later is announced; a notice goes after five seconds unless hovered or focused, an error
 * stays until dismissed. Nothing here takes focus.
 */

import { el } from './ui';

export type ToastKind = 'notice' | 'error';

const NOTICE_MS = 5000;
const MAX_NOTICES = 3;

let lists: { notice: HTMLElement; error: HTMLElement } | undefined;

/** Creates both regions at the end of the body. Call once, before anything can toast. */
export const mountToasts = (): void => {
  if (lists) return;
  const section = el('section', 'toasts');
  section.setAttribute('aria-label', 'Notifications');
  const notice = el('div', 'toasts__list');
  notice.setAttribute('role', 'status');
  const error = el('div', 'toasts__list');
  error.setAttribute('role', 'alert');
  section.append(notice, error);
  document.body.append(section);
  lists = { notice, error };
};

/** Focus must not be lost with a removed toast; the page's main region takes it. */
const removeToast = (item: HTMLElement) => {
  if (item.contains(document.activeElement)) document.getElementById('main')?.focus();
  item.remove();
};

export const toast = (text: string, kind: ToastKind = 'notice'): void => {
  const list = lists?.[kind];
  if (!list) return;

  const item = el('div', 'toast');
  const body = el('p', 'toast__text', text);
  const close = el('button', 'toast__close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Dismiss');
  item.append(body, close);

  let timer: number | undefined;
  const dismiss = () => {
    window.clearTimeout(timer);
    removeToast(item);
  };
  close.addEventListener('click', dismiss);

  if (kind === 'notice') {
    const start = () => {
      window.clearTimeout(timer);
      if (item.matches(':hover') || item.contains(document.activeElement)) return;
      timer = window.setTimeout(dismiss, NOTICE_MS);
    };
    item.addEventListener('pointerenter', () => window.clearTimeout(timer));
    item.addEventListener('pointerleave', start);
    item.addEventListener('focusin', () => window.clearTimeout(timer));
    item.addEventListener('focusout', (event) => {
      if (!(event.relatedTarget instanceof Node) || !item.contains(event.relatedTarget)) start();
    });
    start();
    while (list.children.length >= MAX_NOTICES) {
      const oldest = list.firstElementChild;
      if (!(oldest instanceof HTMLElement)) break;
      removeToast(oldest);
    }
  }
  list.append(item);
};
