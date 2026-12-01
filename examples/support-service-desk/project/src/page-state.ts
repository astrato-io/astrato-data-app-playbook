/**
 * Page states: one message that covers the board when every object shares the cause (the data could
 * not be loaded, the app needs publishing again, no bug matches the filters), and a strip for being
 * offline. The filter bar and header stay usable above it, and the board keeps its box underneath
 * (`visibility: hidden`, not `display: none`) so the objects keep their size.
 */

import { AstratoAppRuntimeError } from '@astrato-io/app-runtime';

import { button, el } from './ui';

export type PageStateKind =
  | { readonly kind: 'republish' }
  | { readonly kind: 'unavailable'; readonly message: string; readonly requestId: string | undefined; readonly retryable: boolean }
  | { readonly kind: 'no-data'; readonly filtered: boolean };

export const classify = (error: unknown): PageStateKind => {
  if (error instanceof AstratoAppRuntimeError) {
    const detail = error.response?.error;
    if (error.status === 409 && detail?.code === 'app_unavailable') return { kind: 'republish' };
    return {
      kind: 'unavailable',
      message: detail?.message ?? error.message,
      requestId: detail?.requestId,
      retryable: detail?.retryable === true,
    };
  }
  return {
    kind: 'unavailable',
    message: error instanceof Error ? error.message.split('\nQuery:')[0]! : '',
    requestId: undefined,
    retryable: false,
  };
};

export interface PageStateActions {
  retry(): void;
  clearFilters(): void;
}

export interface PageStateView {
  readonly element: HTMLElement;
  show(state: PageStateKind, actions: PageStateActions): void;
  hide(): void;
}

export const createPageState = (board: HTMLElement): PageStateView => {
  const element = el('section', 'page-state');
  element.setAttribute('aria-labelledby', 'page-state-title');
  element.hidden = true;
  const title = el('h2', 'page-state__title');
  title.id = 'page-state-title';
  title.tabIndex = -1;
  const message = el('p', 'page-state__message');
  const request = el('p', 'page-state__request');
  request.hidden = true;
  const code = el('code');
  request.append('Request ID: ', code);
  const action = button('primary page-state__action', '', () => undefined);
  action.hidden = true;
  element.append(title, message, request, action);

  let onAction: () => void = () => undefined;
  action.addEventListener('click', () => onAction());

  const hide = () => {
    if (element.hidden) return;
    element.hidden = true;
    board.inert = false;
  };

  return {
    element,
    hide,
    show(state, actions) {
      request.hidden = true;
      action.hidden = true;
      if (state.kind === 'republish') {
        title.textContent = 'This app needs to be published again';
        message.textContent = 'It was published against an earlier version of its data model. Reloading returns the same message.';
      } else if (state.kind === 'no-data') {
        title.textContent = state.filtered ? 'No data for the current filters' : 'There is no data yet';
        message.textContent = state.filtered ? 'No bug matches every filter at once.' : 'The model returned no bugs.';
        if (state.filtered) {
          action.textContent = 'Clear filters';
          onAction = actions.clearFilters;
          action.hidden = false;
        }
      } else {
        title.textContent = 'The data could not be loaded';
        message.textContent = state.message || 'Astrato did not return the bugs.';
        if (state.requestId) {
          code.textContent = state.requestId;
          request.hidden = false;
        }
        if (state.retryable) {
          action.textContent = 'Retry';
          onAction = actions.retry;
          action.hidden = false;
        }
      }
      element.hidden = false;
      board.inert = true;
      title.focus();
    },
  };
};

/** "You are offline": a strip along the bottom, present from page load so the change is announced. */
export const createOfflineStrip = (): HTMLElement => {
  const strip = el('div', 'offline', 'You are offline. The page shows the data it last loaded; changes cannot be saved until the connection returns.');
  strip.setAttribute('role', 'status');
  const sync = () => {
    strip.hidden = navigator.onLine;
  };
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  sync();
  return strip;
};
