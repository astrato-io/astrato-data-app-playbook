/** Crew Pocket data: every job from the semantic layer, with the governed Job Ready measure on each row. */

import type { Data } from './layer';

export const TODAY = '2026-10-14';
const DAY = 86_400_000;
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const toDate = (iso: string): Date => new Date(`${iso}T12:00:00Z`);
export const iso = (d: Date): string => d.toISOString().slice(0, 10);
export const addDays = (isoDate: string, n: number): string => iso(new Date(toDate(isoDate).getTime() + n * DAY));
export const dayShort = (isoDate: string): string => `${WD[toDate(isoDate).getUTCDay()]} ${toDate(isoDate).getUTCDate()} ${MON[toDate(isoDate).getUTCMonth()]}`;
export const dayWord = (isoDate: string): string => (isoDate === TODAY ? 'Today' : isoDate === addDays(TODAY, 1) ? 'Tomorrow' : dayShort(isoDate));
export const weekdayOf = (isoDate: string): string => WD[toDate(isoDate).getUTCDay()]!;

const workdays = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const w = toDate(d).getUTCDay();
    if (w !== 0 && w !== 6) out.push(d);
  }
  return out;
};
export const PAST_DAYS = workdays('2026-08-17', TODAY);
export const FUTURE_DAYS = workdays(TODAY, '2026-10-23');
export const WEEKS8 = ['2026-08-17', '2026-08-24', '2026-08-31', '2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28', '2026-10-05'];
export const THIS_WEEK = '2026-10-12';

export interface Job {
  readonly id: string;
  readonly title: string;
  readonly worker: string;
  readonly crew: string;
  readonly site: string;
  readonly area: string;
  readonly date: string;
  readonly time: string;
  readonly priority: string;
  readonly rank: number;
  readonly status: string;
  readonly item: string;
  readonly supplier: string;
  readonly eta: string;
  readonly slack: number;
  readonly permit: string;
  readonly contact: string;
  readonly weather: string;
  readonly hours: number;
  readonly matOk: boolean;
  readonly permitOk: boolean;
  readonly accessOk: boolean;
  readonly weatherOk: boolean;
  /** The governed Job Ready measure for this one job, 1 or 0. */
  readonly ready: boolean;
  readonly ready1: boolean;
  readonly ready2: boolean;
}

export interface HistRow {
  readonly worker: string;
  readonly crew: string;
  readonly date: string;
  readonly week: string;
  readonly planned: number;
  readonly done: number;
  readonly onTime: number;
  readonly ready: number;
}

type R = Record<string, string | number>;
const n = (r: R, k: string): number => Number(r[k] ?? 0);
const s = (r: R, k: string): string => String(r[k] ?? '');

export const loadJobs = async (data: Data): Promise<Job[]> => {
  const rows = await data.query(
    'Jobs',
    ['Job ID', 'Job Title', 'Worker', 'Crew', 'Site', 'Area', 'Job Date', 'Start Time', 'Priority', 'Priority Rank', 'Status', 'Material Item', 'Supplier', 'Delivery Eta', 'Delivery Slack Days', 'Permit Name', 'Access Contact', 'Weather Note', 'Duration Hrs', 'Materials Ok', 'Permit Ok', 'Access Ok', 'Weather Ok'],
    ['Jobs Ready', 'Jobs Ready If Delivery Slips 1 Day', 'Jobs Ready If Delivery Slips 2 Days'],
    [{ field: 'Job Date', values: FUTURE_DAYS }],
  );
  return rows
    .map((r) => ({
      id: s(r, 'Job ID'), title: s(r, 'Job Title'), worker: s(r, 'Worker'), crew: s(r, 'Crew'), site: s(r, 'Site'), area: s(r, 'Area'), date: s(r, 'Job Date'), time: s(r, 'Start Time'),
      priority: s(r, 'Priority'), rank: n(r, 'Priority Rank'), status: s(r, 'Status'), item: s(r, 'Material Item'), supplier: s(r, 'Supplier'), eta: s(r, 'Delivery Eta'), slack: n(r, 'Delivery Slack Days'),
      permit: s(r, 'Permit Name'), contact: s(r, 'Access Contact'), weather: s(r, 'Weather Note'), hours: n(r, 'Duration Hrs'),
      matOk: n(r, 'Materials Ok') === 1, permitOk: n(r, 'Permit Ok') === 1, accessOk: n(r, 'Access Ok') === 1, weatherOk: n(r, 'Weather Ok') === 1,
      ready: n(r, 'Jobs Ready') === 1, ready1: n(r, 'Jobs Ready If Delivery Slips 1 Day') === 1, ready2: n(r, 'Jobs Ready If Delivery Slips 2 Days') === 1,
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.rank - b.rank || a.time.localeCompare(b.time));
};

export const loadHistory = async (data: Data): Promise<HistRow[]> => {
  const rows = await data.query('Jobs', ['Worker', 'Crew', 'Job Date', 'Week Start'], ['Jobs Planned', 'Jobs Done', 'Jobs On Time', 'Jobs Ready'], [{ field: 'Job Date', values: PAST_DAYS }]);
  return rows.map((r) => ({ worker: s(r, 'Worker'), crew: s(r, 'Crew'), date: s(r, 'Job Date'), week: s(r, 'Week Start'), planned: n(r, 'Jobs Planned'), done: n(r, 'Jobs Done'), onTime: n(r, 'Jobs On Time'), ready: n(r, 'Jobs Ready') }));
};

export interface Check {
  readonly key: 'materials' | 'permit' | 'access' | 'weather';
  readonly title: string;
  readonly ok: boolean;
  readonly detail: string;
  readonly short: string;
}

/** The four checks behind Job Ready, in plain words. `slip` pushes the delivery later by that many days. */
export const checksOf = (j: Job, slip = 0): Check[] => {
  const matOk = j.slack >= slip;
  const eta = j.eta ? addDays(j.eta, slip) : '';
  const matDetail = j.item === 'None needed' ? 'No materials needed' : matOk ? (j.slack - slip === 0 ? `${j.item} arrives on the day (${dayShort(eta)})` : `${j.item} here by ${dayShort(eta)}`) : `${j.item} due ${dayShort(eta)}, after the job`;
  return [
    { key: 'materials', title: 'Materials', ok: matOk, detail: matDetail, short: 'Waiting on delivery' },
    { key: 'permit', title: 'Permit', ok: j.permitOk, detail: j.permit === 'Not needed' ? 'No permit needed' : j.permitOk ? `${j.permit} signed` : `${j.permit} not signed yet`, short: 'Permit not signed' },
    { key: 'access', title: 'Access', ok: j.accessOk, detail: j.accessOk ? `${j.contact} confirmed access` : `${j.contact} has not confirmed access`, short: 'Access not confirmed' },
    { key: 'weather', title: 'Weather', ok: j.weatherOk, detail: j.weatherOk ? j.weather : `${j.weather}, not safe outside`, short: 'Weather not safe' },
  ];
};
export const whyBlocked = (j: Job, slip = 0): string => {
  const bad = checksOf(j, slip).filter((c) => !c.ok);
  return bad.length ? bad.map((c) => c.short).join(' + ') : 'Ready';
};
