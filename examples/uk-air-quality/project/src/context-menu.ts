/**
 * The right-click menu, as the Workbook has one.
 *
 * Astrato's own menu (apps/web/tiny-client/src/context-menu) offers query insights, copy, export
 * and — when the click landed on a table cell — that cell's value. The same shape is reproduced
 * here, with the items an App can actually serve.
 *
 * A `<dialog>` rather than a plain div, for the same reason the calendar is one: it brings the
 * focus trap, Escape, inertness and a backdrop that catches the click that dismisses it. It is
 * positioned at the pointer instead of centred, and flipped when it would leave the viewport.
 */

const EDGE = 8;

export interface MenuItem {
  readonly label: string;
  /** Shown greyed, with `title` as the explanation, when the action cannot be offered. */
  readonly disabled?: boolean;
  readonly title?: string;
  run?(): void | Promise<void>;
}

export interface ContextMenu {
  readonly element: HTMLDialogElement;
  open(at: { x: number; y: number }, items: readonly MenuItem[]): void;
  close(): void;
}

export const createContextMenu = (): ContextMenu => {
  const element = document.createElement('dialog');
  element.className = 'context-menu';
  element.setAttribute('aria-label', 'Object menu');

  // The backdrop covers the page, so a click anywhere outside the list lands on the dialog itself.
  element.addEventListener('click', (event) => {
    if (event.target === element) element.close();
  });

  const list = document.createElement('div');
  list.className = 'context-menu-list';
  list.setAttribute('role', 'menu');
  element.append(list);

  const place = (x: number, y: number): void => {
    const box = element.getBoundingClientRect();
    const left = x + box.width + EDGE > window.innerWidth ? x - box.width : x;
    const top = y + box.height + EDGE > window.innerHeight ? y - box.height : y;
    element.style.position = 'fixed';
    element.style.margin = '0';
    element.style.left = `${Math.max(EDGE, Math.min(left, window.innerWidth - box.width - EDGE))}px`;
    element.style.top = `${Math.max(EDGE, Math.min(top, window.innerHeight - box.height - EDGE))}px`;
  };

  return {
    element,
    open(at, items) {
      list.replaceChildren(
        ...items.map((item) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'context-menu-item';
          button.setAttribute('role', 'menuitem');
          button.textContent = item.label;
          if (item.title) button.title = item.title;
          if (item.disabled) {
            // `aria-disabled` rather than `disabled`: a disabled button takes no pointer events, so
            // it can never show the tooltip that says why it is unavailable.
            button.setAttribute('aria-disabled', 'true');
          } else {
            button.addEventListener('click', () => {
              element.close();
              void item.run?.();
            });
          }
          return button;
        }),
      );
      if (element.open) element.close();
      element.showModal();
      // After `showModal`: a closed dialog has no box to measure.
      place(at.x, at.y);
    },
    close() {
      if (element.open) element.close();
    },
  };
};
