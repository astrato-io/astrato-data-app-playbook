import type { createAstratoApp } from '@astrato-io/app-runtime';

export type AstratoApp = Awaited<ReturnType<typeof createAstratoApp>>;

/** Every object on the page shares one selection group, so one click filters the whole board. */
export const GROUP = 'board';

/** A selection as the selection service reports it. A chart writes the key inside `field`. */
export interface SelectionLike {
  readonly fieldKey?: unknown;
  readonly field?: { readonly fieldKey?: unknown; readonly name?: unknown };
  readonly values?: readonly unknown[];
  /** `between` for a range (the price filter); absent for a list of clicked values. */
  readonly operator?: unknown;
}

export const selectionKey = (selection: SelectionLike): string | undefined => {
  if (typeof selection.fieldKey === 'string') return selection.fieldKey;
  if (typeof selection.field?.fieldKey === 'string') return selection.field.fieldKey;
  return undefined;
};

/** `[Orders].[Sub-Category]` reads as `Sub-Category`. */
export const columnName = (fieldKey: string): string => /\[([^\]]+)\]$/.exec(fieldKey)?.[1] ?? fieldKey;
