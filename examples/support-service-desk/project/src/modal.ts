/**
 * A modal built on the native `<dialog>`: `showModal()` makes the rest of the page inert, keeps Tab
 * inside, closes on Escape and returns focus to what opened it. A click on the backdrop does not
 * close it (a half-filled form should not vanish by accident). One dialog exists only while it is
 * open: it is added to the page on open and removed when it closes.
 */

import { button, el, icon } from './ui';

export interface Modal {
  readonly dialog: HTMLDialogElement;
  readonly body: HTMLElement;
  readonly actions: HTMLElement;
  close(): void;
}

let counter = 0;

export const openModal = (title: string, size: 's' | 'm', onClosed?: () => void): Modal => {
  const dialog = el('dialog', `dialog dialog--${size}`);
  const titleId = `dialog-title-${++counter}`;
  dialog.setAttribute('aria-labelledby', titleId);

  const head = el('div', 'dialog__head');
  const heading = el('h2', '', title);
  heading.id = titleId;
  const closeButton = button('icon-button', '', () => dialog.close());
  closeButton.setAttribute('aria-label', 'Close');
  closeButton.append(icon('close'));
  head.append(heading, closeButton);

  const body = el('div', 'dialog__body');
  const actions = el('div', 'dialog__actions');
  dialog.append(head, body, actions);
  document.body.append(dialog);
  dialog.addEventListener('close', () => {
    dialog.remove();
    onClosed?.();
  });
  dialog.showModal();
  return { dialog, body, actions, close: () => dialog.close() };
};
