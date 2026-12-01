/** Crew Pocket: what is my next job, and is it ready? A phone-first app for crews, with an office board behind it. */

import { createCharts, GREEN, RED, AMBER, ORANGE, BLUE, type ChartSpec } from './charts';
import { FUTURE_DAYS, THIS_WEEK, TODAY, WEEKS8, checksOf, dayShort, dayWord, loadHistory, loadJobs, weekdayOf, whyBlocked, type HistRow, type Job } from './data';
import { createData, loadCatalog, type AstratoApp } from './layer';
import { toXlsx } from './xlsx';

type Tab = 'jobs' | 'week' | 'office';
type Reason = 'No access' | 'Materials not here' | 'Permit missing' | 'Weather unsafe' | 'Something else';
interface Request {
  id: string;
  jobId: string;
  worker: string;
  title: string;
  site: string;
  reason: Reason;
  note: string;
  status: 'pending' | 'approved' | 'declined';
  answer: string;
  seeded?: boolean;
}
interface Local {
  worker: string;
  done: Record<string, 'pending' | 'signed'>;
  requests: Request[];
  notices: { worker: string; text: string }[];
}

const KEY = 'crew-pocket-v1';
const PROMPT =
  'Build a phone-first app for site crews, cleaners and drivers who have never had data. One question: what is my next job and is it ready? ' +
  'Let them pick their name, show a ranked list of jobs with a clear READY or BLOCKED badge and the reason, and big Done / Blocked buttons that send to an office approval step. ' +
  'Add a tidy my-week view with sparklines, streak and wins that feels good, not like surveillance. Give the office a what-if: what if a delivery slips a day? ' +
  'Define Job Ready once in the semantic layer: materials delivered, permit signed, access confirmed, weather fit.';

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const svgTick = (): string => '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const svgCross = (): string => '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>';
const first = (name: string): string => name.split(' ')[0] ?? name;
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

export const runApp = async (app: AstratoApp, root: HTMLElement): Promise<void> => {
  const catalog = await loadCatalog(app);
  const data = createData(app, catalog);
  const charts = createCharts(app, catalog);
  const [jobs, hist] = await Promise.all([loadJobs(data), loadHistory(data)]);
  const workers = [...new Map(jobs.map((j) => [j.worker, j.crew])).entries()].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
  const crews = [...new Set(workers.map(([, c]) => c))];

  // ------------------------------------------------------------ mocked write-back state
  const blank = (): Local => ({ worker: '', done: {}, requests: [], notices: [] });
  let local: Local = blank();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) local = { ...blank(), ...(JSON.parse(raw) as Local) };
  } catch {
    // storage can be blocked; the app still works without it
  }
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(local));
    } catch {
      // ignore
    }
  };
  const seedRequests = () => {
    if (local.requests.some((r) => r.seeded)) return;
    const reasonOf = (j: Job): Reason => (!j.accessOk ? 'No access' : !j.matOk ? 'Materials not here' : !j.permitOk ? 'Permit missing' : 'Weather unsafe');
    const picks = jobs.filter((j) => !j.ready && j.status === 'Open' && j.date >= TODAY && j.worker !== local.worker);
    const seen = new Set<string>();
    for (const j of picks) {
      if (seen.size >= 2) break;
      if (seen.has(j.crew)) continue;
      seen.add(j.crew);
      local.requests.push({ id: `seed-${j.id}`, jobId: j.id, worker: j.worker, title: j.title, site: j.site, reason: reasonOf(j), note: '', status: 'pending', answer: '', seeded: true });
    }
    save();
  };

  let tab: Tab = 'jobs';
  let scenarioDays = 1;
  let scenarioSupplier = 'All deliveries';
  let renderId = 0;
  let showAllLater = false;

  const byId = new Map(jobs.map((j) => [j.id, j]));
  const reqOf = (id: string): Request | undefined => local.requests.find((r) => r.jobId === id);
  /** Jobs this person can still do: not done, not moved by the office, not waiting on an answer. */
  const openJobs = (worker: string): Job[] =>
    jobs.filter((j) => j.worker === worker && j.status === 'Open' && !local.done[j.id] && !(reqOf(j.id) && reqOf(j.id)!.status !== 'declined'));
  const doneToday = (worker: string): Job[] => jobs.filter((j) => j.worker === worker && j.date === TODAY && (j.status === 'Done' || local.done[j.id]));

  // ------------------------------------------------------------ shell
  root.replaceChildren();
  const shell = el('div', 'shell');
  const header = el('header', 'top');
  const main = el('main', 'main');
  const nav = el('nav', 'tabs');
  const toasts = el('div', 'toasts');
  const sheetHost = el('div', 'sheet-host');
  shell.append(header, main, nav);
  root.append(shell, toasts, sheetHost);

  const toast = (text: string, undo?: () => void) => {
    const t = el('div', 'toast');
    t.append(el('span', undefined, text));
    if (undo) {
      const b = el('button', 'toast-undo', 'Undo');
      b.onclick = () => {
        undo();
        t.remove();
      };
      t.append(b);
    }
    toasts.append(t);
    setTimeout(() => t.remove(), undo ? 5500 : 3200);
  };

  const closeSheet = () => sheetHost.replaceChildren();
  const openSheet = (build: (sheet: HTMLElement) => void) => {
    const veil = el('div', 'veil');
    const sheet = el('div', 'sheet');
    veil.onclick = closeSheet;
    sheet.append(Object.assign(el('div', 'grab'), {}));
    build(sheet);
    sheetHost.replaceChildren(veil, sheet);
  };

  const renderHeader = () => {
    header.replaceChildren();
    const brand = el('div', 'brand');
    brand.innerHTML = `<span class="logo">${svgTick()}</span><span class="brand-name">Crew Pocket</span>`;
    const help = el('button', 'help');
    help.type = 'button';
    help.textContent = '?';
    help.setAttribute('aria-label', 'How was this app built?');
    const tip = el('div', 'tip');
    tip.append(el('strong', undefined, 'Built from one prompt'), el('p', undefined, PROMPT));
    const wrap = el('div', 'help-wrap');
    wrap.append(help, tip);
    help.onclick = () => wrap.classList.toggle('open');
    header.append(brand);
    if (local.worker) {
      const me = el('button', 'me');
      me.type = 'button';
      me.innerHTML = `<span class="avatar">${local.worker.split(' ').map((p) => p[0]).join('')}</span><span>${first(local.worker)}</span>`;
      me.onclick = () => {
        local.worker = '';
        save();
        route();
      };
      header.append(me);
    }
    header.append(wrap);
  };

  const renderNav = () => {
    nav.replaceChildren();
    const pending = local.requests.filter((r) => r.status === 'pending').length + Object.values(local.done).filter((v) => v === 'pending').length;
    const items: [Tab, string, string][] = [
      ['jobs', 'Next job', '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none"/></svg>'],
      ['week', 'My week', '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 18V11M10 18V6M16 18v-9M21 18v-5" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" fill="none"/></svg>'],
      ['office', 'Office', '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M5 20V9l7-5 7 5v11zM10 20v-6h4v6" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" fill="none"/></svg>'],
    ];
    for (const [id, label, icon] of items) {
      const b = el('button', `tab${tab === id ? ' on' : ''}`);
      b.type = 'button';
      b.innerHTML = `${icon}<span>${label}</span>`;
      if (id === 'office' && pending) b.append(el('i', 'dot', String(pending)));
      b.onclick = () => {
        tab = id;
        route();
      };
      nav.append(b);
    }
  };

  const route = () => {
    renderId += 1;
    charts.clear('page');
    renderHeader();
    closeSheet();
    if (!local.worker && tab !== 'office') {
      nav.hidden = true;
      renderPicker();
      return;
    }
    nav.hidden = false;
    renderNav();
    main.className = `main view-${tab}`;
    main.replaceChildren();
    if (tab === 'jobs') renderJobs();
    else if (tab === 'week') renderWeek();
    else renderOffice();
    charts.flush();
    main.scrollTo?.({ top: 0 });
    window.scrollTo({ top: 0 });
  };

  const chartBox = (spec: ChartSpec, className: string): HTMLElement => {
    const box = el('div', `chart ${className}`);
    box.append(el('div', 'shimmer'));
    charts.mount(box, spec, 'page');
    return box;
  };

  // ------------------------------------------------------------ picker
  function renderPicker() {
    main.className = 'main view-picker';
    main.replaceChildren();
    const hero = el('section', 'pick-hero rise');
    hero.append(el('p', 'kicker', dayShort(TODAY)), el('h1', undefined, 'Who is checking in?'), el('p', 'lead', 'Tap your name. You will see your next job and whether it is ready to start.'));
    main.append(hero);
    for (const crew of crews) {
      const group = el('section', 'crew-group rise');
      group.append(el('h2', undefined, crew));
      const grid = el('div', 'name-grid');
      for (const [name, c] of workers.filter(([, c]) => c === crew)) {
        void c;
        const b = el('button', 'name-btn');
        b.type = 'button';
        b.innerHTML = `<span class="avatar big">${name.split(' ').map((p) => p[0]).join('')}</span><span>${name}</span>`;
        b.onclick = () => {
          local.worker = name;
          tab = 'jobs';
          seedRequests();
          save();
          route();
        };
        grid.append(b);
      }
      group.append(grid);
      main.append(group);
    }
    const office = el('button', 'office-link', 'I am in the office');
    office.type = 'button';
    office.onclick = () => {
      tab = 'office';
      seedRequests();
      route();
    };
    main.append(office);
  }

  // ------------------------------------------------------------ jobs
  function badge(j: Job): HTMLElement {
    const b = el('span', `badge ${j.ready ? 'ready' : 'blocked'}`);
    b.innerHTML = `${j.ready ? svgTick() : svgCross()}<span>${j.ready ? 'READY' : 'BLOCKED'}</span>`;
    return b;
  }

  function checksGrid(j: Job): HTMLElement {
    const grid = el('ul', 'checks');
    for (const c of checksOf(j)) {
      const li = el('li', c.ok ? 'ok' : 'bad');
      li.innerHTML = `<span class="mark">${c.ok ? svgTick() : svgCross()}</span><span class="ct"><b>${c.title}</b><small></small></span>`;
      li.querySelector('small')!.textContent = c.detail;
      grid.append(li);
    }
    return grid;
  }

  function markDone(j: Job) {
    local.done[j.id] = 'pending';
    save();
    toast(`Done. Nice one, ${first(j.worker)}.`, () => {
      delete local.done[j.id];
      save();
      route();
    });
    route();
  }

  function blockedSheet(j: Job) {
    openSheet((sheet) => {
      sheet.append(el('h3', undefined, 'What is stopping you?'), el('p', 'sub', `${j.title} at ${j.site}`));
      const likely = (['No access', 'Materials not here', 'Permit missing', 'Weather unsafe', 'Something else'] as Reason[]).sort((a, b) => Number(!(a === pick(j))) - Number(!(b === pick(j))));
      const list = el('div', 'reasons');
      let chosen: Reason | undefined;
      const note = el('textarea', 'note-input');
      note.placeholder = 'Anything the office should know? (optional)';
      const send = el('button', 'btn big go', 'Send to office');
      send.disabled = true;
      for (const r of likely) {
        const b = el('button', 'reason', r);
        b.type = 'button';
        b.onclick = () => {
          chosen = r;
          list.querySelectorAll('.reason').forEach((x) => x.classList.toggle('on', x === b));
          send.disabled = false;
        };
        list.append(b);
      }
      send.onclick = () => {
        if (!chosen) return;
        local.requests.push({ id: `req-${j.id}-${Date.now()}`, jobId: j.id, worker: j.worker, title: j.title, site: j.site, reason: chosen, note: note.value.trim(), status: 'pending', answer: '' });
        save();
        closeSheet();
        toast('Sent. The office will come back to you.');
        route();
      };
      sheet.append(list, note, send);
    });
  }
  const pick = (j: Job): Reason => (!j.accessOk ? 'No access' : !j.matOk ? 'Materials not here' : !j.permitOk ? 'Permit missing' : !j.weatherOk ? 'Weather unsafe' : 'Something else');

  function jobCard(j: Job, hero: boolean): HTMLElement {
    const card = el('article', `job ${hero ? 'hero' : ''} ${j.ready ? 'is-ready' : 'is-blocked'}`);
    const head = el('div', 'job-head');
    const when = el('div', 'when');
    when.append(el('span', 'time', j.time), el('span', 'day', dayWord(j.date)));
    head.append(when, badge(j));
    const title = el('h3', undefined, j.title);
    const meta = el('p', 'meta');
    meta.textContent = `${j.site}, ${j.area} · about ${j.hours} hours${j.priority === 'Urgent' ? ' · URGENT' : ''}`;
    card.append(head, title, meta);
    if (!j.ready) {
      const why = el('p', 'why');
      why.textContent = `Why: ${whyBlocked(j)}`;
      card.append(why);
    }
    if (hero) {
      card.append(checksGrid(j), actions(j));
    } else {
      const more = el('div', 'more');
      more.hidden = true;
      more.append(checksGrid(j), actions(j));
      const toggle = el('button', 'toggle', 'Details');
      toggle.type = 'button';
      toggle.onclick = () => {
        more.hidden = !more.hidden;
        toggle.textContent = more.hidden ? 'Details' : 'Close';
      };
      card.append(toggle, more);
    }
    return card;
  }

  function actions(j: Job): HTMLElement {
    const row = el('div', 'actions');
    const done = el('button', 'btn big ok-btn');
    done.type = 'button';
    done.innerHTML = `${svgTick()}<span>Done</span>`;
    done.onclick = () => markDone(j);
    const blocked = el('button', 'btn big stop-btn');
    blocked.type = 'button';
    blocked.innerHTML = `${svgCross()}<span>${j.ready ? 'Blocked' : 'Tell office'}</span>`;
    blocked.onclick = () => blockedSheet(j);
    row.append(done, blocked);
    return row;
  }

  function renderJobs() {
    const me = local.worker;
    const mine = openJobs(me);
    const hour = 7;
    main.append(
      Object.assign(el('section', 'greet rise'), {
        innerHTML: `<p class="kicker">${dayShort(TODAY)}</p><h1>${hour < 12 ? 'Morning' : 'Hello'}, ${first(me)}</h1>`,
      }),
    );
    for (const note of local.notices.filter((x) => x.worker === me)) {
      const box = el('div', 'notice rise');
      box.append(el('b', undefined, 'Heads up from the office'), el('span', undefined, note.text));
      const x = el('button', 'x', 'Got it');
      x.onclick = () => {
        local.notices = local.notices.filter((n2) => n2 !== note);
        save();
        route();
      };
      box.append(x);
      main.append(box);
    }
    for (const r of local.requests.filter((x) => x.worker === me && x.status !== 'pending' && !x.seeded)) {
      const box = el('div', `notice ${r.status} rise`);
      box.append(el('b', undefined, r.status === 'approved' ? 'Office said yes' : 'Office said try again'), el('span', undefined, `${r.title}: ${r.answer}`));
      main.append(box);
    }
    const next = mine[0];
    if (next) {
      const hc = jobCard(next, true);
      hc.classList.add('rise');
      main.append(el('h2', 'sec rise', 'Your next job'), hc);
    } else {
      const empty = el('div', 'empty rise');
      empty.innerHTML = '<div class="big-tick">' + svgTick() + '</div><h3>All clear</h3><p>Nothing left on your list. Put the kettle on.</p>';
      main.append(empty);
    }
    const waiting = local.requests.filter((r) => r.worker === me && r.status === 'pending');
    if (waiting.length) {
      const box = el('section', 'card rise');
      box.append(el('h2', 'sec', 'Waiting on the office'));
      for (const r of waiting) {
        const row = el('div', 'wait-row');
        row.append(el('b', undefined, r.title), el('span', undefined, `${r.reason}. Sent just now.`));
        box.append(row);
      }
      main.append(box);
    }
    const later = mine.slice(1);
    if (later.length) {
      main.append(el('h2', 'sec rise', `Then, in order (${later.length})`));
      let lastDay = '';
      const list = el('div', 'job-list');
      (showAllLater ? later : later.slice(0, 5)).forEach((j, i) => {
        if (j.date !== lastDay) {
          list.append(el('h4', 'day-h', dayWord(j.date)));
          lastDay = j.date;
        }
        const row = jobCard(j, false);
        row.style.setProperty('--i', String(Math.min(i, 8)));
        const rank = el('span', 'rank', String(i + 2));
        row.prepend(rank);
        row.classList.add('rise');
        list.append(row);
      });
      main.append(list);
      if (!showAllLater && later.length > 5) {
        const more = el('button', 'btn ghost', `Show the other ${later.length - 5} jobs`);
        more.type = 'button';
        more.onclick = () => {
          showAllLater = true;
          route();
        };
        main.append(more);
      }
    }
    const dayCard = el('section', 'card rise');
    dayCard.append(el('h2', 'sec', 'Your next 8 working days'), el('p', 'sub', 'Green is ready to go. Red needs something sorted first.'));
    dayCard.append(
      chartBox(
        { type: 'bar', view: 'Jobs', dims: ['Day Label'], measures: [{ name: 'Jobs Ready' }, { name: 'Jobs Blocked' }], filters: [{ field: 'Worker', values: [me] }, { field: 'Job Date', values: FUTURE_DAYS }], sort: 'dimension', stacked: true, colours: [GREEN, RED], legend: true, labels: true },
        'h200',
      ),
    );
    main.append(dayCard);
    const done = doneToday(me);
    if (done.length) {
      const box = el('section', 'card rise');
      box.append(el('h2', 'sec', `Done today (${done.length})`));
      for (const j of done) {
        const row = el('div', 'done-row');
        const waitingTick = local.done[j.id] === 'pending';
        row.innerHTML = `<span class="mark">${svgTick()}</span><span><b></b><small>${waitingTick ? 'Waiting for the office to tick it off' : 'Signed off'}</small></span>`;
        row.querySelector('b')!.textContent = j.title;
        box.append(row);
      }
      main.append(box);
    }
  }

  // ------------------------------------------------------------ week
  const weekStats = (rows: HistRow[]) => {
    const byWeek = new Map<string, { planned: number; done: number; onTime: number; ready: number }>();
    for (const r of rows) {
      const w = byWeek.get(r.week) ?? { planned: 0, done: 0, onTime: 0, ready: 0 };
      w.planned += r.planned;
      w.done += r.done;
      w.onTime += r.onTime;
      w.ready += r.ready;
      byWeek.set(r.week, w);
    }
    return byWeek;
  };
  const pct = (a: number, b: number): number => (b ? Math.round((a / b) * 100) : 0);

  function dayStatus(me: string, day: string): { planned: number; done: number } {
    const h = hist.filter((r) => r.worker === me && r.date === day);
    let planned = sum(h.map((r) => r.planned));
    let done = sum(h.map((r) => r.done));
    if (day === TODAY) {
      const t = jobs.filter((j) => j.worker === me && j.date === TODAY);
      planned = t.length;
      done = t.filter((j) => j.status === 'Done' || local.done[j.id]).length;
    }
    return { planned, done };
  }

  function streakOf(me: string): number {
    let streak = 0;
    const today = dayStatus(me, TODAY);
    if (today.planned && today.done === today.planned) streak += 1;
    const days = [...new Set(hist.filter((r) => r.date < TODAY).map((r) => r.date))].sort().reverse();
    for (const d of days) {
      const s = dayStatus(me, d);
      if (s.planned && s.done === s.planned) streak += 1;
      else break;
    }
    return streak;
  }

  function delta(now: number, before: number, unit = ''): HTMLElement {
    const d = now - before;
    const chip = el('span', `delta ${d > 0 ? 'up' : d < 0 ? 'down' : 'flat'}`);
    chip.textContent = d === 0 ? 'Same as the week before' : `${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)}${unit} on the week before`;
    return chip;
  }

  function kpi(label: string, value: string, sub: HTMLElement, spec: ChartSpec): HTMLElement {
    const c = el('div', 'kpi');
    const num = el('div', 'kpi-num', value);
    c.append(el('span', 'kpi-label', label), num, sub, chartBox(spec, 'spark'));
    return c;
  }

  function renderWeek() {
    const me = local.worker;
    const mineHist = hist.filter((r) => r.worker === me);
    const weeks = weekStats(mineHist);
    const last = weeks.get(WEEKS8[7]!) ?? { planned: 0, done: 0, onTime: 0, ready: 0 };
    const prior = weeks.get(WEEKS8[6]!) ?? { planned: 0, done: 0, onTime: 0, ready: 0 };
    const streak = streakOf(me);
    main.append(Object.assign(el('section', 'greet rise'), { innerHTML: `<p class="kicker">Week of ${dayShort(THIS_WEEK)}</p><h1>Your week, ${first(me)}</h1>` }));

    const streakCard = el('section', 'card streak rise');
    const big = el('div', 'streak-big');
    big.innerHTML = `<span class="n">${streak}</span><span class="l">${streak === 1 ? 'day' : 'days'} with every job done</span>`;
    const dots = el('div', 'dots');
    const recent = [...new Set(mineHist.map((r) => r.date))].sort().slice(-10);
    for (const d of recent) {
      const s = dayStatus(me, d);
      const full = s.planned > 0 && s.done === s.planned;
      const dot = el('div', `dot-day ${full ? 'full' : s.done > 0 ? 'part' : 'none'}${d === TODAY ? ' today' : ''}`);
      dot.innerHTML = `<i>${full ? svgTick() : ''}</i><small>${weekdayOf(d)[0]}</small>`;
      dot.title = `${dayShort(d)}: ${s.done} of ${s.planned}`;
      dots.append(dot);
    }
    streakCard.append(big, dots, el('p', 'sub', streak >= 3 ? 'That is steady graft. Keep it rolling.' : 'A new run starts with your next finished day.'));
    main.append(streakCard);

    const kp = el('section', 'kpis rise');
    const filt = [{ field: 'Worker', values: [me] }, { field: 'Week Start', values: WEEKS8 }];
    kp.append(
      kpi('Jobs finished last week', String(last.done), delta(last.done, prior.done), { type: 'line', view: 'Jobs', dims: ['Week Start'], measures: [{ name: 'Jobs Done' }], filters: filt, bare: true, area: true }),
      kpi('Done on time', `${pct(last.onTime, last.done)}%`, delta(pct(last.onTime, last.done), pct(prior.onTime, prior.done), ' pts'), { type: 'line', view: 'Jobs', dims: ['Week Start'], measures: [{ name: 'On Time Rate' }], filters: filt, bare: true, area: true }),
      kpi('Ready when you got there', `${pct(last.ready, last.planned)}%`, delta(pct(last.ready, last.planned), pct(prior.ready, prior.planned), ' pts'), { type: 'line', view: 'Jobs', dims: ['Week Start'], measures: [{ name: 'Ready Rate' }], filters: filt, bare: true, area: true }),
    );
    main.append(kp);

    const wk = el('section', 'card rise');
    wk.append(el('h2', 'sec', 'This week, day by day'), chartBox({ type: 'bar', view: 'Jobs', dims: ['Day Label'], measures: [{ name: 'Jobs Planned' }, { name: 'Jobs Done' }], filters: [{ field: 'Worker', values: [me] }, { field: 'Week Start', values: [THIS_WEEK] }], sort: 'dimension', colours: ['#d9cdb9', GREEN], legend: false, labels: true }, 'h200'));
    wk.insertBefore(Object.assign(el('p', 'sub'), { innerHTML: '<b class="key plan"></b> Planned <b class="key done"></b> Done' }), wk.querySelector('.chart'));
    main.append(wk);

    const total4 = sum(WEEKS8.slice(4).map((w) => weeks.get(w)?.done ?? 0));
    const best = Math.max(...WEEKS8.map((w) => weeks.get(w)?.done ?? 0));
    const longest = (() => {
      let run = 0;
      let top = 0;
      for (const d of [...new Set(mineHist.map((r) => r.date))].sort()) {
        const s = dayStatus(me, d);
        run = s.planned && s.done === s.planned ? run + 1 : 0;
        top = Math.max(top, run);
      }
      return top;
    })();
    const wins = el('section', 'card wins rise');
    wins.append(el('h2', 'sec', 'Your wins'));
    const items: [string, string][] = [
      [`${total4} jobs finished in the last 4 weeks`, 'Every one of those was somebody else not having to do it.'],
      [`Your best week was ${best} jobs`, 'Not bad. Beat it if you like, or do not.'],
      [`Longest run: ${longest} days in a row with every job done`, 'That is the one to tell people about.'],
      [`${pct(sum(WEEKS8.map((w) => weeks.get(w)?.ready ?? 0)), sum(WEEKS8.map((w) => weeks.get(w)?.planned ?? 0)))}% of your jobs were ready when you arrived`, 'When one is not, tap Blocked and the office takes it from there.'],
    ];
    for (const [t, sub] of items) {
      const row = el('div', 'win');
      row.innerHTML = `<span class="mark">${svgTick()}</span><span><b></b><small></small></span>`;
      row.querySelector('b')!.textContent = t;
      row.querySelector('small')!.textContent = sub;
      wins.append(row);
    }
    main.append(wins);

    const exp = el('button', 'btn ghost', 'Download my week (Excel)');
    exp.type = 'button';
    exp.onclick = () => {
      const table = {
        columns: ['Day', 'Jobs planned', 'Jobs done', 'Done on time', 'Ready when planned'],
        rows: [...new Set(mineHist.filter((r) => r.week >= WEEKS8[4]!).map((r) => r.date))].sort().map((d) => {
          const h = mineHist.filter((r) => r.date === d);
          return [dayShort(d), sum(h.map((r) => r.planned)), sum(h.map((r) => r.done)), sum(h.map((r) => r.onTime)), sum(h.map((r) => r.ready))];
        }),
      };
      save2(`crew-pocket-${first(me).toLowerCase()}-week.xlsx`, table);
    };
    main.append(exp);
  }

  const save2 = (name: string, table: { columns: string[]; rows: unknown[][] }) => {
    const url = URL.createObjectURL(toXlsx(table));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Spreadsheet downloaded.');
  };

  // ------------------------------------------------------------ office
  const supplierList = (): string[] => ['All deliveries', ...[...new Set(jobs.filter((j) => j.supplier !== '-').map((j) => j.supplier))].sort()];
  const openAll = (): Job[] => jobs.filter((j) => j.status === 'Open' && !local.done[j.id] && !(reqOf(j.id) && reqOf(j.id)!.status === 'approved'));
  const flipped = (days: number, supplier: string): Job[] => openAll().filter((j) => j.ready && j.slack < days && j.slack !== 99 && (supplier === 'All deliveries' || j.supplier === supplier));
  const readyUnder = (days: number, supplier: string): number => openAll().filter((j) => j.ready).length - flipped(days, supplier).length;

  function renderOffice() {
    seedRequests();
    const all = openAll();
    const readyNow = all.filter((j) => j.ready).length;
    main.append(Object.assign(el('section', 'greet rise'), { innerHTML: `<p class="kicker">${dayShort(TODAY)} · office board</p><h1>What needs you today</h1>` }));

    // KPI sparklines
    const weeklyAll = weekStats(hist);
    const w1 = weeklyAll.get(WEEKS8[7]!)!;
    const w0 = weeklyAll.get(WEEKS8[6]!)!;
    const kp = el('section', 'kpis rise');
    const filt = [{ field: 'Week Start', values: WEEKS8 }];
    kp.append(
      kpi('Jobs ready, next 8 days', `${pct(readyNow, all.length)}%`, Object.assign(el('span', 'delta flat'), { textContent: `${readyNow} of ${all.length} jobs` }), { type: 'line', view: 'Jobs', dims: ['Week Start'], measures: [{ name: 'Ready Rate' }], filters: filt, bare: true, area: true }),
      kpi('Jobs finished last week', String(w1.done), delta(w1.done, w0.done), { type: 'line', view: 'Jobs', dims: ['Week Start'], measures: [{ name: 'Jobs Done' }], filters: filt, bare: true, area: true }),
      kpi('Done on time', `${pct(w1.onTime, w1.done)}%`, delta(pct(w1.onTime, w1.done), pct(w0.onTime, w0.done), ' pts'), { type: 'line', view: 'Jobs', dims: ['Week Start'], measures: [{ name: 'On Time Rate' }], filters: filt, bare: true, area: true }),
    );
    main.append(kp);

    // approval queue
    const queue = el('section', 'card rise');
    const pendingReq = local.requests.filter((r) => r.status === 'pending');
    const pendingDone = Object.entries(local.done).filter(([, v]) => v === 'pending').map(([id]) => byId.get(id)).filter((j): j is Job => !!j);
    queue.append(el('h2', 'sec', `Waiting for you (${pendingReq.length + pendingDone.length})`));
    if (!pendingReq.length && !pendingDone.length) queue.append(el('p', 'sub', 'Nothing waiting. The crews are getting on with it.'));
    for (const r of pendingReq) {
      const row = el('div', 'q-row');
      const text = el('div', 'q-text');
      text.append(el('b', undefined, `${r.worker} cannot start: ${r.title}`), el('small', undefined, `${r.site} · ${r.reason}${r.note ? ` · "${r.note}"` : ''}`));
      const yes = el('button', 'btn sm ok-btn', 'Approve and re-plan');
      const no = el('button', 'btn sm ghost', 'Decline, try it');
      yes.onclick = () => {
        r.status = 'approved';
        r.answer = 'Moved to the next working day. Nothing for you to do.';
        save();
        toast(`Approved. ${first(r.worker)} has been told.`);
        route();
      };
      no.onclick = () => {
        r.status = 'declined';
        r.answer = 'The office has chased it. Please try to start.';
        save();
        toast(`Declined. ${first(r.worker)} has been told.`);
        route();
      };
      const act = el('div', 'q-act');
      act.append(yes, no);
      row.append(text, act);
      queue.append(row);
    }
    for (const j of pendingDone) {
      const row = el('div', 'q-row');
      const text = el('div', 'q-text');
      text.append(el('b', undefined, `${j.worker} finished: ${j.title}`), el('small', undefined, `${j.site} · tick it off`));
      const yes = el('button', 'btn sm ok-btn', 'Sign off');
      yes.onclick = () => {
        local.done[j.id] = 'signed';
        save();
        toast('Signed off.');
        route();
      };
      const act = el('div', 'q-act');
      act.append(yes);
      row.append(text, act);
      queue.append(row);
    }
    main.append(queue);

    // scenario
    const sc = el('section', 'card scenario rise');
    sc.append(el('h2', 'sec', 'What if a delivery slips?'), el('p', 'sub', 'Pick how late it lands and whose it is. We show which ready jobs turn red.'));
    const seg = el('div', 'seg');
    for (const d of [0, 1, 2]) {
      const b = el('button', `seg-b${scenarioDays === d ? ' on' : ''}`, d === 0 ? 'On time' : d === 1 ? 'A day late' : '2 days late');
      b.type = 'button';
      b.onclick = () => {
        scenarioDays = d;
        route();
      };
      seg.append(b);
    }
    const select = el('select', 'select');
    for (const s of supplierList()) select.append(Object.assign(el('option', undefined, s), { value: s, selected: s === scenarioSupplier }));
    select.setAttribute('aria-label', 'Supplier');
    select.onchange = () => {
      scenarioSupplier = select.value;
      route();
    };
    const hit = flipped(scenarioDays, scenarioSupplier);
    const after = readyUnder(scenarioDays, scenarioSupplier);
    const out = el('div', 'outcome');
    out.innerHTML = `<div><small>Ready now</small><b>${readyNow}</b></div><div class="arrow">to</div><div class="${hit.length ? 'bad' : ''}"><small>Ready then</small><b>${after}</b></div><div><small>Jobs hit</small><b>${hit.length}</b></div>`;
    sc.append(seg, select, out);
    const govNote = el('p', 'note');
    const governed = scenarioDays === 0 ? readyNow : scenarioDays === 1 ? all.filter((j) => j.ready1).length : all.filter((j) => j.ready2).length;
    govNote.textContent = scenarioSupplier === 'All deliveries' ? `Matches the governed measure Jobs Ready If Delivery Slips: ${governed}.` : `Only ${scenarioSupplier} deliveries slip.`;
    sc.append(govNote);
    if (hit.length) {
      const ul = el('ul', 'flips');
      for (const j of hit.slice(0, 6)) {
        const li = el('li');
        li.innerHTML = '<b></b><small></small>';
        li.querySelector('b')!.textContent = `${j.worker}: ${j.title}`;
        li.querySelector('small')!.textContent = `${dayShort(j.date)} · ${j.site} · ${j.item} from ${j.supplier}`;
        ul.append(li);
      }
      if (hit.length > 6) ul.append(el('li', 'more-li', `and ${hit.length - 6} more`));
      sc.append(ul);
      const warn = el('button', 'btn go', `Warn ${new Set(hit.map((j) => j.worker)).size} crew members`);
      warn.type = 'button';
      warn.onclick = () => {
        for (const w of new Set(hit.map((j) => j.worker))) {
          const mine = hit.filter((j) => j.worker === w);
          local.notices = local.notices.filter((n2) => n2.worker !== w);
          local.notices.push({ worker: w, text: `${scenarioSupplier === 'All deliveries' ? 'A delivery' : `${scenarioSupplier}`} may land ${scenarioDays} day${scenarioDays > 1 ? 's' : ''} late. ${mine.length} of your jobs could be blocked: ${mine.map((j) => j.title).slice(0, 2).join(', ')}.` });
        }
        save();
        toast('Warnings sent. They show on each crew member’s Next job screen.');
      };
      sc.append(warn);
    }
    sc.append(Object.assign(el('p', 'sub'), { innerHTML: '<b class="key g"></b> Ready now <b class="key a"></b> If 1 day late <b class="key r"></b> If 2 days late' }));
    sc.append(
      chartBox(
        { type: 'bar', view: 'Jobs', dims: ['Day Label'], measures: [{ name: 'Jobs Ready' }, { name: 'Jobs Ready If Delivery Slips 1 Day' }, { name: 'Jobs Ready If Delivery Slips 2 Days' }], filters: [{ field: 'Job Date', values: FUTURE_DAYS }], sort: 'dimension', colours: [GREEN, AMBER, RED], legend: false },
        'h240',
      ),
    );
    main.append(sc);

    // why held up
    const why = el('section', 'card rise');
    why.append(el('h2', 'sec', 'What is holding jobs up'), el('p', 'sub', 'Count of jobs failing each check, by crew.'));
    why.append(
      chartBox(
        { type: 'bar', view: 'Jobs', dims: ['Crew'], measures: [{ name: 'Held Up By Delivery' }, { name: 'Held Up By Permit' }, { name: 'Held Up By Access' }, { name: 'Held Up By Weather' }], filters: [{ field: 'Job Date', values: FUTURE_DAYS }], horizontal: true, stacked: true, sort: 'dimension', colours: [ORANGE, AMBER, BLUE, '#9a8f7e'], legend: true },
        'h220',
      ),
    );
    main.append(why);

    // crew table with sparklines
    const tbl = el('section', 'card rise');
    tbl.append(el('h2', 'sec', 'Crews at a glance'));
    for (const crew of crews) {
      const cj = all.filter((j) => j.crew === crew);
      const row = el('div', 'crew-row');
      const left = el('div', 'crew-info');
      const r = cj.filter((j) => j.ready).length;
      left.append(el('b', undefined, crew), el('small', undefined, `${cj.length} jobs coming up · ${cj.length - r} blocked`));
      const rate = el('div', `crew-rate ${pct(r, cj.length) < 60 ? 'low' : ''}`, `${pct(r, cj.length)}%`);
      row.append(left, rate, chartBox({ type: 'line', view: 'Jobs', dims: ['Week Start'], measures: [{ name: 'Ready Rate' }], filters: [{ field: 'Crew', values: [crew] }, { field: 'Week Start', values: WEEKS8 }], bare: true, area: true }, 'spark sm'));
      tbl.append(row);
    }
    main.append(tbl);

    // board export
    const exp = el('button', 'btn ghost', 'Download the job board (Excel)');
    exp.type = 'button';
    exp.onclick = () =>
      save2('crew-pocket-job-board.xlsx', {
        columns: ['Day', 'Start', 'Crew member', 'Crew', 'Site', 'Job', 'Ready now', 'Why not', 'Ready if delivery 1 day late', 'Ready if delivery 2 days late', `Scenario: ${scenarioDays} day(s), ${scenarioSupplier}`],
        rows: all.map((j) => [dayShort(j.date), j.time, j.worker, j.crew, j.site, j.title, j.ready ? 'Yes' : 'No', whyBlocked(j), j.ready1 ? 'Yes' : 'No', j.ready2 ? 'Yes' : 'No', j.ready && !hit.includes(j) ? 'Ready' : whyBlocked(j, scenarioDays)]),
      });
    main.append(exp);
    const reset = el('button', 'reset', 'Reset the demo');
    reset.type = 'button';
    reset.onclick = () => {
      local = blank();
      save();
      tab = 'jobs';
      route();
    };
    main.append(reset);
  }

  route();
  void renderId;
};
