/**
 * A small answer cache for the app's own engine queries (the Filters panel and its histogram).
 *
 * The same few questions are asked on every open — the room types, the amenity list for every
 * listing, the price histogram — and the answers only change with the data. Keeping the pending
 * promise means a warm-up and a click that arrive together share one request. A failed request is
 * forgotten so the next open tries again.
 */

import type { AstratoApp } from './runtime';

const TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 80;

type Answer = { response?: { data?: Record<string, unknown[]> | unknown[][] } };

const answers = new Map<string, { at: number; answer: Promise<Answer> }>();

export const cachedGetData = (app: AstratoApp, query: object): Promise<Answer> => {
  const key = JSON.stringify([app.dataBinding.semanticLayerId, query]);
  const hit = answers.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.answer;
  const answer = app.client.hostServices.engine.getData({ semanticLayerId: app.dataBinding.semanticLayerId, query } as never) as Promise<Answer>;
  answers.set(key, { at: Date.now(), answer });
  if (answers.size > MAX_ENTRIES) answers.delete(answers.keys().next().value!);
  answer.catch(() => {
    if (answers.get(key)?.answer === answer) answers.delete(key);
  });
  return answer;
};
