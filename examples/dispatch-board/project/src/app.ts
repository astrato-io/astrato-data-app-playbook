/** Dispatch Board (dummy data): late jobs on a live map, reassign one and watch the whole day recalculate in the semantic layer. */

import { createCharts, AMBER, NAVY, RED, TEAL, type Charts } from './charts';
import { createDispatchMap, type JobPt, type VanPt, type RouteLine } from './map';
import { createData, loadCatalog, type AstratoApp, type Catalog, type Data, type Row } from './layer';
import { DRIVER_IDS, clone, keysFor, scenarioId, withMove, type Move, type Scenario, type Snapshot, type TrailEntry } from './model';
import { download, el, gbp, pct1, signed } from './ui';
import { toXlsx } from './xlsx';

const GROUP = 'board';
const PROMPT =
  'Build "Dispatch Board" for a UK field-service dispatcher: a live map of Greater Manchester with 12 vans and 80 jobs, late jobs flagged red, a timeline by driver and a driver table with sparklines. ' +
  'Click or drag a late job onto another driver and show, before I confirm, the new ETA, on-time rate and overtime cost, all from the semantic layer. Confirming writes back through a mocked approval trail with undo. ' +
  'Add scenarios (driver off sick, +15% jobs), KPI sparklines with change vs yesterday, Excel export, subtle animation and a restrained shader.';

interface Totals {
  onTime: number;
  late: number;
  otHours: number;
  otCost: number;
  jobs: number;
  atRisk: number;
  vsOnTime: number;
  vsLate: number;
  vsOtHours: number;
  vsOtCost: number;
}
interface Cand {
  to: string;
  toName: string;
  rank: number;
  etaLabel: string;
  lateAfter: number;
  lateBefore: number;
  onTime: number;
  late: number;
  otHours: number;
  otCost: number;
  dLate?: number;
  dCost?: number;
  blocked?: string;
}

const TOTAL_MEASURES = ['Plan On-Time %', 'Plan Late Jobs', 'Plan Overtime Hours', 'Plan Overtime Cost', 'Plan Jobs', 'Plan At-Risk Jobs', 'On-Time vs Yesterday', 'Late Jobs vs Yesterday', 'Overtime Hours vs Yesterday', 'Overtime Cost vs Yesterday'];
const num = (r: Row | undefined, k: string): number => Number(r?.[k] ?? 0);
const toTotals = (r: Row | undefined): Totals => ({
  onTime: num(r, 'Plan On-Time %'), late: num(r, 'Plan Late Jobs'), otHours: num(r, 'Plan Overtime Hours'), otCost: num(r, 'Plan Overtime Cost'), jobs: num(r, 'Plan Jobs'), atRisk: num(r, 'Plan At-Risk Jobs'),
  vsOnTime: num(r, 'On-Time vs Yesterday'), vsLate: num(r, 'Late Jobs vs Yesterday'), vsOtHours: num(r, 'Overtime Hours vs Yesterday'), vsOtCost: num(r, 'Overtime Cost vs Yesterday'),
});

export const runApp = async (app: AstratoApp, root: HTMLElement): Promise<void> => {
  const catalog: Catalog = await loadCatalog(app);
  const data: Data = createData(app, catalog);
  const charts: Charts = createCharts(app, catalog);
  const selections = app.client.hostServices.selections;
  selections.setSelectionMode?.('manual', GROUP);

  // ------------------------------------------------------------------ state (UI only)
  let scenario: Scenario = { surge: false, sick: null };
  let moves: Move[] = [];
  let trail: TrailEntry[] = [];
  let preview: Move | undefined;
  let openJob: string | undefined;
  let trailId = 1;
  const undo: Snapshot[] = [];
  let names = new Map<string, string>();
  let gridCache = new Map<string, Row[]>();
  let lastStops: Row[] = [];
  let lastDrivers: Row[] = [];
  let lastVans: Row[] = [];
  let lastCands: Cand[] = [];
  let lastCandsJob: string | undefined;
  let selDriver: string | undefined;
  let lastFocus = '';
  let baseTotals: Totals | undefined;
  let previewTotals: Totals | undefined;
  let candCache = new Map<string, Cand[]>();
  let renderToken = 0;

  const scn = (): string => scenarioId(scenario);
  const planMoves = (): Move[] => (preview ? withMove(moves, preview) : moves);
  const driverLabel = (id: string): string => names.get(id) ?? id;

  // ------------------------------------------------------------------ shell
  root.replaceChildren();
  const top = el('header', 'top');
  const kpis = el('section', 'kpis');
  const stage = el('main', 'stage');
  const mapCard = el('section', 'card mapcard');
  const side = el('aside', 'card side');
  const timelineCard = el('section', 'card timeline');
  const lower = el('section', 'lower');
  const tableCard = el('section', 'card drivers');
  const trailCard = el('section', 'card trail');
  stage.append(mapCard, side);
  lower.append(tableCard, trailCard);
  root.append(top, kpis, stage, timelineCard, lower);

  // ------------------------------------------------------------------ header
  const brand = el('div', 'brand');
  brand.innerHTML = '<span class="logo" aria-hidden="true"></span><div><h1>Dispatch Board</h1><p>Northline Field Services &middot; Greater Manchester &middot; Fri 16 Oct</p></div>';
  const controls = el('div', 'controls');
  const surge = el('label', 'switch');
  const surgeBox = el('input');
  surgeBox.type = 'checkbox';
  surge.append(surgeBox, el('span', 'track'), el('span', undefined, '+15% jobs'));
  const sickWrap = el('label', 'select');
  sickWrap.append(el('span', undefined, 'Off sick'));
  const sick = el('select');
  sickWrap.append(sick);
  const undoBtn = el('button', 'btn ghost', 'Undo');
  undoBtn.type = 'button';
  const xlsxBtn = el('button', 'btn ghost', 'Export Excel');
  xlsxBtn.type = 'button';
  const tip = el('span', 'tip');
  tip.tabIndex = 0;
  tip.setAttribute('role', 'button');
  tip.setAttribute('aria-label', 'The prompt that could have built this app');
  tip.append(el('span', 'i', 'i'), el('span', 'bubble', PROMPT));
  controls.append(surge, sickWrap, undoBtn, xlsxBtn, tip);
  top.append(brand, controls);

  // ------------------------------------------------------------------ KPI cards (native sparklines)
  const KPI = [
    { key: 'onTime', title: 'On-time rate', spark: 'Hist On-Time %', colour: TEAL, good: 'up' as const },
    { key: 'late', title: 'Late jobs', spark: 'Hist Late Jobs', colour: RED, good: 'down' as const },
    { key: 'otHours', title: 'Overtime hours', spark: 'Hist Overtime Hours', colour: AMBER, good: 'down' as const },
    { key: 'otCost', title: 'Overtime cost', spark: 'Hist Overtime Cost', colour: NAVY, good: 'down' as const },
  ];
  const kpiEls = new Map<string, { value: HTMLElement; was: HTMLElement; chg: HTMLElement; card: HTMLElement }>();
  for (const k of KPI) {
    const card = el('div', 'kpi');
    const head = el('div', 'kpi-head');
    head.append(el('span', 'kpi-title', k.title), el('span', 'kpi-chg'));
    const value = el('div', 'kpi-value', '–');
    const was = el('div', 'kpi-was');
    const spark = el('div', 'spark');
    card.append(head, value, was, spark, el('div', 'kpi-note', '14-day trend'));
    kpis.append(card);
    kpiEls.set(k.key, { value, was, chg: head.querySelector('.kpi-chg') as HTMLElement, card });
    charts.mount(spark, { type: 'line', view: 'History', dims: ['Day'], measures: [k.spark], bare: true, area: true, colour: k.colour }, 'kpi');
  }
  const fmtKpi = (key: string, t: Totals): string => (key === 'onTime' ? pct1(t.onTime) : key === 'late' ? String(Math.round(t.late)) : key === 'otHours' ? `${t.otHours.toFixed(1)} h` : gbp(t.otCost));
  const kpiChange = (key: string, t: Totals): { text: string; good: boolean } => {
    if (key === 'onTime') return { text: `${signed(t.vsOnTime, 1)} pts vs yesterday`, good: t.vsOnTime >= 0 };
    if (key === 'late') return { text: `${signed(t.vsLate, 0)} vs yesterday`, good: t.vsLate <= 0 };
    if (key === 'otHours') return { text: `${signed(t.vsOtHours, 1)} h vs yesterday`, good: t.vsOtHours <= 0 };
    return { text: `${t.vsOtCost >= 0 ? '+' : '−'}${gbp(Math.abs(t.vsOtCost))} vs yesterday`, good: t.vsOtCost <= 0 };
  };

  // ------------------------------------------------------------------ map card (native scatter) and timeline (native heat map)
  const mapHead = el('div', 'card-head');
  const mapTitle = el('div');
  mapTitle.append(el('h2', undefined, 'Jobs and vans across Greater Manchester'), el('p', undefined, 'Live at 11:30. Dots are jobs (red late, amber at risk, teal on time); tags are vans. Click a late job to see the vans that could take it.'));
  const legend = el('div', 'legend');
  legend.innerHTML = `<span><i style="background:${RED}"></i>Late</span><span><i style="background:${AMBER}"></i>At risk</span><span><i style="background:${TEAL}"></i>On time</span><span><i class="van-key"></i>Van</span><span><i class="line-key"></i>Route</span>`;
  mapHead.append(mapTitle, legend);
  const previewBar = el('div', 'previewbar');
  previewBar.hidden = true;
  const mapHost = el('div', 'chart map');
  const dmap = createDispatchMap(mapHost);
  mapCard.append(mapHead, previewBar, mapHost);

  const tlHead = el('div', 'card-head');
  const tlTitle = el('div');
  tlTitle.append(el('h2', undefined, 'Timeline by driver'), el('p', undefined, 'Arrival slot of every job, 30-minute columns from 08:00. Move a job and watch the rows change.'));
  tlHead.append(tlTitle);
  const tlHost = el('div', 'chart tl');
  timelineCard.append(tlHead, tlHost);

  // ------------------------------------------------------------------ data access (every number comes from the layer)
  const totalsFor = async (keys: string[]): Promise<Totals> => toTotals((await data.query('Routes', [], TOTAL_MEASURES, [{ field: 'Route Key', values: keys }]))[0]);
  const driversFor = (keys: string[]): Promise<Row[]> =>
    data.query('Routes', ['Driver ID', 'Driver Name', 'Skills', 'Status', 'Finish Label'], ['Plan Jobs', 'Plan On-Time %', 'Plan Late Jobs', 'Plan Overtime Hours', 'Driver Load %'], [{ field: 'Route Key', values: keys }]);
  const stopsFor = (keys: string[]): Promise<Row[]> =>
    data.query('Stops', ['Job ID', 'Job Label', 'Driver ID', 'Driver Name', 'Customer', 'Town', 'Skill', 'Eta Label', 'Window Label', 'Status'], ['Stop Late Minutes', 'Stop ETA Minute', 'Map Lat', 'Map Lon', 'Prev Lat', 'Prev Lon', 'Stop Sequence'], [{ field: 'Route Key', values: keys }]);
  const vansFor = (keys: string[]): Promise<Row[]> =>
    data.query('Routes', ['Driver ID', 'Driver Name', 'Van State', 'Status'], ['Van Lat', 'Van Lon'], [{ field: 'Route Key', values: keys }]);
  const gridFor = async (): Promise<Row[]> => {
    const key = scn();
    const cached = gridCache.get(key);
    if (cached) return cached;
    const rows = await data.query(
      'Grid',
      ['Job ID', 'Job Label', 'From Driver', 'To Driver', 'To Name', 'Eta After Label'],
      ['Cand Rank', 'Cand On-Time %', 'Cand Late Jobs', 'Cand Overtime Hours', 'Cand Overtime Cost', 'Cand Job Late After Min', 'Cand Job Late Before Min', 'Cand Delta Late Jobs', 'Cand Delta Overtime Cost'],
      [{ field: 'Scenario ID', values: [key] }],
    );
    gridCache.set(key, rows);
    return rows;
  };

  const applyPlanFilter = (keys: string[]): void => {
    const fieldKey = catalog.dimension('Route Key', 'Stops').key;
    selections.clearAllSelections(GROUP);
    selections.selectValues(GROUP, { fieldKey, field: { fieldKey }, operator: 'inList', values: [...keys, 'LANDMARK'] } as never);
    selections.applyPendingSelections(GROUP);
  };

  // ------------------------------------------------------------------ candidates for a late job
  const candidatesFor = async (jobLabel: string, jobId: string): Promise<Cand[]> => {
    const ck = `${scn()}|${jobLabel}|${moves.map((m) => `${m.job}>${m.to}`).join(',')}`;
    const cached = candCache.get(ck);
    if (cached) return cached;
    const rows = (await gridFor()).filter((r) => String(r['Job ID']) === jobId);
    const current = moves.find((m) => m.job === jobId);
    const out: Cand[] = [];
    for (const r of rows) {
      const to = String(r['To Driver']);
      if (current && current.to === to) continue;
      const base: Cand = {
        to, toName: String(r['To Name']), rank: num(r, 'Cand Rank'), etaLabel: String(r['Eta After Label']), lateAfter: num(r, 'Cand Job Late After Min'), lateBefore: num(r, 'Cand Job Late Before Min'),
        onTime: num(r, 'Cand On-Time %'), late: num(r, 'Cand Late Jobs'), otHours: num(r, 'Cand Overtime Hours'), otCost: num(r, 'Cand Overtime Cost'), dLate: num(r, 'Cand Delta Late Jobs'), dCost: num(r, 'Cand Delta Overtime Cost'),
      };
      if (moves.length) {
        // the grid is relative to the scenario baseline; with other moves staged, ask the layer about this exact plan
        const origin = String(r['From Driver']);
        const hypo = keysFor(scn(), withMove(moves, { job: jobId, label: jobLabel, from: current?.from ?? origin, to }));
        if (!hypo) {
          out.push({ ...base, blocked: 'Driver is at the change limit' });
          continue;
        }
        const [t, st] = await Promise.all([
          totalsFor(hypo),
          data.query('Stops', ['Eta Label'], ['Stop Late Minutes'], [{ field: 'Route Key', values: hypo }, { field: 'Job ID', values: [jobId] }]),
        ]);
        Object.assign(base, { onTime: t.onTime, late: t.late, otHours: t.otHours, otCost: t.otCost, etaLabel: String(st[0]?.['Eta Label'] ?? '–'), lateAfter: num(st[0], 'Stop Late Minutes'), dLate: undefined, dCost: undefined });
      }
      out.push(base);
    }
    out.sort((a, b) => Number(!!a.blocked) - Number(!!b.blocked) || (moves.length ? a.late - b.late || a.otCost - b.otCost : a.rank - b.rank));
    candCache.set(ck, out);
    return out;
  };

  // ------------------------------------------------------------------ rendering
  const renderKpis = (): void => {
    if (!baseTotals) return;
    const shown = previewTotals ?? baseTotals;
    for (const k of KPI) {
      const e = kpiEls.get(k.key)!;
      e.value.textContent = fmtKpi(k.key, shown);
      const c = kpiChange(k.key, shown);
      e.chg.textContent = c.text;
      e.chg.className = `kpi-chg ${c.good ? 'good' : 'bad'}`;
      e.card.classList.toggle('previewing', !!previewTotals);
      e.was.textContent = previewTotals ? `now ${fmtKpi(k.key, baseTotals)}` : '';
      e.value.classList.remove('pulse');
      void e.value.offsetWidth;
      e.value.classList.add('pulse');
    }
  };

  const renderPreviewBar = (): void => {
    previewBar.hidden = !preview;
    if (!preview || !previewTotals || !baseTotals) return;
    const b = baseTotals;
    const p = previewTotals;
    previewBar.replaceChildren();
    const text = el('div', 'pv-text');
    text.innerHTML = `<strong>Previewing</strong> ${preview.label} &rarr; ${driverLabel(preview.to)}<span>late jobs <b>${Math.round(b.late)}</b> &rarr; <b>${Math.round(p.late)}</b> &middot; on-time <b>${pct1(b.onTime)}</b> &rarr; <b>${pct1(p.onTime)}</b> &middot; overtime <b>${gbp(b.otCost)}</b> &rarr; <b>${gbp(p.otCost)}</b></span>`;
    const confirmBtn = el('button', 'btn primary', 'Confirm reassignment');
    confirmBtn.type = 'button';
    confirmBtn.addEventListener('click', () => confirmMove());
    const cancel = el('button', 'btn ghost', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => void setPreview(undefined));
    previewBar.append(text, confirmBtn, cancel);
  };

  const renderSide = async (token: number): Promise<void> => {
    const late = lastStops.filter((r) => r['Status'] === 'Late').sort((a, b) => num(b, 'Stop Late Minutes') - num(a, 'Stop Late Minutes'));
    side.replaceChildren();
    const head = el('div', 'card-head');
    const t = el('div');
    t.append(el('h2', undefined, late.length ? `${late.length} jobs running late` : 'No late jobs'), el('p', undefined, late.length ? 'Pick one, then a driver. Or drag a job onto a driver row below.' : 'Every job reaches its window. Try the +15% jobs switch or send a driver home sick.'));
    head.append(t);
    side.append(head);
    const list = el('div', 'joblist');
    side.append(list);
    const grid = await gridFor();
    if (token !== renderToken) return;
    for (const r of late) {
      const id = String(r['Job ID']);
      const label = String(r['Job Label']);
      const item = el('div', `job${openJob === id ? ' open' : ''}`);
      item.draggable = true;
      item.addEventListener('dragstart', (ev) => {
        ev.dataTransfer?.setData('text/plain', id);
        dragJob = { id, label };
        document.body.classList.add('dragging');
        void markDropTargets(id, label);
      });
      item.addEventListener('dragend', () => {
        document.body.classList.remove('dragging');
        tableCard.querySelectorAll('.drop').forEach((n) => n.classList.remove('drop'));
      });
      const best = grid.filter((g) => String(g['Job ID']) === id).sort((a, b) => num(a, 'Cand Rank') - num(b, 'Cand Rank'))[0];
      const main = el('button', 'job-main');
      main.type = 'button';
      main.innerHTML = `<span class="dot late"></span><span class="job-t"><b>${label}</b><small>${r['Customer']} &middot; window ${r['Window Label']} &middot; ETA ${r['Eta Label']}</small></span><span class="job-late">+${Math.round(num(r, 'Stop Late Minutes'))} min</span>`;
      main.addEventListener('click', () => void toggleJob(id, label));
      item.append(main);
      const sub = el('div', 'job-sub');
      sub.append(el('span', undefined, `${r['Driver Name']}`));
      if (best && !moves.some((m) => m.job === id)) {
        const dl = num(best, 'Cand Delta Late Jobs');
        const fix = el('span', 'best', `Best fix: ${String(best['To Name']).split(' ')[0]} (${String(best['To Driver'])})${dl < 0 ? `, ${dl} late` : ''}`);
        sub.append(fix);
      }
      item.append(sub);
      if (openJob === id) {
        const box = el('div', 'cands');
        box.append(el('p', 'cands-load', 'Asking the semantic layer…'));
        item.append(box);
        void candidatesFor(label, id).then((cs) => {
          if (token !== renderToken || openJob !== id) return;
          lastCands = cs;
          lastCandsJob = id;
          drawMap();
          box.replaceChildren(el('p', 'cands-h', moves.length ? 'Each option is the whole day recalculated with your other changes' : 'Whole-day result if this job moves to…'));
          for (const [i, c] of cs.slice(0, 7).entries()) {
            const row = el('button', `cand${c.blocked ? ' blocked' : ''}${!c.blocked && baseTotals && c.late > baseTotals.late ? ' worse' : ''}${preview?.to === c.to && preview.job === id ? ' on' : ''}`);
            row.type = 'button';
            row.disabled = !!c.blocked;
            const eta = c.lateAfter > 0.5 ? `ETA ${c.etaLabel} (+${Math.round(c.lateAfter)} min)` : `ETA ${c.etaLabel} on time`;
            row.innerHTML = `<span class="c-n"><b>${c.toName}</b>${i === 0 && !c.blocked ? '<em>best</em>' : ''}<small>${c.blocked ?? eta}${!c.blocked && baseTotals && c.late > baseTotals.late ? ' · makes the day worse' : ''}</small></span><span class="c-m"><b>${Math.round(c.late)} late</b><small>${pct1(c.onTime)} on time &middot; ${gbp(c.otCost)} OT</small></span>`;
            row.addEventListener('click', () => void setPreview({ job: id, label, from: moves.find((m) => m.job === id)?.from ?? String(r['Driver ID']), to: c.to }));
            box.append(row);
          }
          if (!cs.length) box.append(el('p', 'cands-load', 'No driver has the skill and van space for this job.'));
        });
      }
      list.append(item);
    }
    if (!late.length) list.append(el('div', 'empty', 'All clear. Nothing to reassign.'));
  };

  let dragJob: { id: string; label: string } | undefined;
  const markDropTargets = async (id: string, label: string): Promise<void> => {
    const cs = await candidatesFor(label, id);
    const ok = new Set(cs.filter((c) => !c.blocked).map((c) => c.to));
    tableCard.querySelectorAll<HTMLElement>('.drv').forEach((n) => n.classList.toggle('drop', ok.has(n.dataset.id ?? '')));
  };

  const renderDrivers = (): void => {
    tableCard.replaceChildren();
    const head = el('div', 'card-head');
    const t = el('div');
    t.append(el('h2', undefined, 'Drivers'), el('p', undefined, 'Shift 08:00 to 16:30. Drop a late job on a highlighted row to preview the move.'));
    head.append(t);
    tableCard.append(head);
    const table = el('div', 'dtable');
    const hdr = el('div', 'drv hdr');
    hdr.innerHTML = '<span>Driver</span><span>Jobs</span><span>On time</span><span>Overtime</span><span>Back at</span><span>Van load</span><span>14-day on time</span>';
    table.append(hdr);
    charts.clear('driverspark');
    for (const r of [...lastDrivers].sort((a, b) => String(a['Driver ID']).localeCompare(String(b['Driver ID'])))) {
      const id = String(r['Driver ID']);
      const off = r['Status'] === 'Off sick';
      const row = el('div', `drv${off ? ' off' : ''}`);
      row.dataset.id = id;
      const load = Math.min(1, num(r, 'Driver Load %'));
      const jobs = num(r, 'Plan Jobs');
      const ot = num(r, 'Plan Overtime Hours');
      row.innerHTML =
        `<span class="d-n"><b>${r['Driver Name']}</b><small>${off ? 'Off sick' : r['Skills']}</small></span><span>${jobs}</span>` +
        `<span class="${jobs && num(r, 'Plan Late Jobs') ? 'bad' : ''}">${jobs ? pct1(num(r, 'Plan On-Time %')) : '–'}</span>` +
        `<span class="${ot > 0.05 ? 'warn' : ''}">${ot > 0.05 ? `${ot.toFixed(1)} h` : '–'}</span><span>${jobs ? r['Finish Label'] : '–'}</span>` +
        `<span class="bar"><i style="width:${Math.round(load * 100)}%"></i></span>`;
      const spark = el('span', 'spark small');
      row.append(spark);
      charts.mount(spark, { type: 'line', view: 'Driver History', dims: ['Day'], measures: ['DH On-Time %'], filters: [{ field: 'Driver ID', values: [id] }], bare: true, area: true, colour: TEAL }, 'driverspark');
      row.addEventListener('dragover', (ev) => {
        if (row.classList.contains('drop')) ev.preventDefault();
      });
      row.addEventListener('drop', (ev) => {
        ev.preventDefault();
        if (!dragJob || !row.classList.contains('drop')) return;
        const stop = lastStops.find((s) => s['Job ID'] === dragJob!.id);
        void setPreview({ job: dragJob.id, label: dragJob.label, from: moves.find((m) => m.job === dragJob!.id)?.from ?? String(stop?.['Driver ID']), to: id });
      });
      row.addEventListener('click', () => {
        if (!row.classList.contains('drop') || !openJob) return;
        const stop = lastStops.find((s) => s['Job ID'] === openJob);
        if (stop) void setPreview({ job: openJob, label: String(stop['Job Label']), from: moves.find((m) => m.job === openJob)?.from ?? String(stop['Driver ID']), to: id });
      });
      table.append(row);
    }
    tableCard.append(table);
    charts.flush();
  };

  const renderTrail = (): void => {
    trailCard.replaceChildren();
    const head = el('div', 'card-head');
    const t = el('div');
    t.append(el('h2', undefined, 'Approval trail'), el('p', undefined, 'Confirmed moves are proposed to the duty manager. Approving writes back to the dispatch system (mocked).'));
    head.append(t);
    trailCard.append(head);
    const list = el('ol', 'tlist');
    if (!trail.length) list.append(el('li', 'empty', 'No changes yet. Reassign a late job to start the trail.'));
    for (const e of [...trail].reverse()) {
      const li = el('li', `t ${e.status}`);
      const when = new Date(e.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      li.append(el('span', 't-time', when), el('div', 't-body'));
      const body = li.querySelector('.t-body') as HTMLElement;
      body.append(el('b', undefined, e.title), el('small', undefined, e.detail));
      const state = el('span', 't-state', { proposed: 'Awaiting approval', approved: 'Written back (mock)', declined: 'Declined, reverted', system: 'Logged' }[e.status]);
      body.append(state);
      if (e.status === 'proposed') {
        const ok = el('button', 'btn tiny primary', 'Approve');
        ok.type = 'button';
        ok.addEventListener('click', () => {
          pushUndo();
          e.status = 'approved';
          renderTrail();
        });
        const no = el('button', 'btn tiny ghost', 'Decline');
        no.type = 'button';
        no.addEventListener('click', () => {
          pushUndo();
          e.status = 'declined';
          if (e.move) moves = moves.filter((m) => m.job !== e.move!.job);
          void refresh();
        });
        const acts = el('div', 't-act');
        acts.append(ok, no);
        body.append(acts);
      }
      list.append(li);
    }
    trailCard.append(list);
    undoBtn.disabled = undo.length === 0;
  };

  // ------------------------------------------------------------------ the map (Leaflet draws what the layer returned)
  const drawMap = (): void => {
    const jobs: JobPt[] = lastStops.map((r) => {
      const status = r['Status'] === 'Late' ? 2 : r['Status'] === 'At risk' ? 1 : 0;
      const id = String(r['Job ID']);
      const late = num(r, 'Stop Late Minutes');
      return {
        id,
        lat: num(r, 'Map Lat'),
        lon: num(r, 'Map Lon'),
        status,
        moved: moves.some((m) => m.job === id) || preview?.job === id,
        label: status === 2 ? `${id} +${Math.round(late)}m` : id,
        tooltip: `${r['Job Label']} · ${r['Customer']}<br>${r['Driver Name']} · window ${r['Window Label']} · ETA ${r['Eta Label']}${late > 0.5 ? ` (+${Math.round(late)} min late)` : ''}`,
      } as JobPt;
    });
    const jobDriver = openJob ? String(lastStops.find((r) => String(r['Job ID']) === openJob)?.['Driver ID'] ?? '') : '';
    let focus = jobDriver || selDriver || '';
    if (!focus) {
      const counts = new Map<string, number>();
      for (const r of lastStops) if (r['Status'] === 'Late') counts.set(String(r['Driver ID']), (counts.get(String(r['Driver ID'])) ?? 0) + 1);
      focus = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    }
    const line = (d: string): [number, number][] => {
      const rows = lastStops.filter((r) => String(r['Driver ID']) === d).sort((a, b) => num(a, 'Stop Sequence') - num(b, 'Stop Sequence'));
      if (!rows.length) return [];
      return [[num(rows[0], 'Prev Lat'), num(rows[0], 'Prev Lon')], ...rows.map((r) => [num(r, 'Map Lat'), num(r, 'Map Lon')] as [number, number])];
    };
    const routes: RouteLine[] = [];
    if (preview) routes.push({ points: line(preview.from), kind: 'from' });
    if (focus) routes.push({ points: line(focus), kind: 'selected' });
    const cands = openJob && !preview ? lastCands.filter((c) => !c.blocked).slice(0, 5) : [];
    const jobRow = openJob ? lastStops.find((r) => String(r['Job ID']) === openJob) : undefined;
    const hints: [[number, number], [number, number]][] = [];
    const vans: VanPt[] = lastVans
      .filter((r) => r['Status'] !== 'Off sick')
      .map((r) => {
        const id = String(r['Driver ID']);
        const ci = cands.findIndex((c) => c.to === id);
        const lat = num(r, 'Van Lat');
        const lon = num(r, 'Van Lon');
        if (ci >= 0 && jobRow) hints.push([[lat, lon], [num(jobRow, 'Map Lat'), num(jobRow, 'Map Lon')]]);
        const role: VanPt['role'] = preview && id === preview.to ? 'target' : ci >= 0 ? 'candidate' : id === focus ? 'selected' : 'plain';
        return { id, lat, lon, role, rank: ci >= 0 ? ci + 1 : undefined, tooltip: `${r['Driver Name']} · ${r['Van State']}${ci >= 0 ? ` · option ${ci + 1}: ${cands[ci]!.etaLabel} ETA` : ''}` };
      });
    const first = lastStops.find((r) => num(r, 'Stop Sequence') === 1);
    const key = `${openJob ?? ''}|${preview?.to ?? ''}|${selDriver ?? ''}|${scn()}`;
    const refit = key !== lastFocus;
    lastFocus = key;
    dmap.draw({
      jobs, vans, routes, hints, refit, selectedJob: openJob,
      depot: first ? { lat: num(first, 'Prev Lat'), lon: num(first, 'Prev Lon') } : undefined,
    });
  };
  dmap.onJob((id) => {
    const stop = lastStops.find((r) => String(r['Job ID']) === id);
    if (stop && stop['Status'] !== 'On time') {
      openJob = openJob === id ? undefined : id;
      if (preview && preview.job !== id) preview = undefined;
      void refresh();
    } else if (stop) toast(`${stop['Job Label']} is on time. Pick a red or amber job to reassign.`);
  });
  dmap.onVan((id) => {
    const cand = openJob ? lastCands.find((c) => c.to === id && !c.blocked) : undefined;
    if (cand && openJob && !preview) {
      const stop = lastStops.find((r) => String(r['Job ID']) === openJob);
      if (stop) void setPreview({ job: openJob, label: String(stop['Job Label']), from: moves.find((m) => m.job === openJob)?.from ?? String(stop['Driver ID']), to: id });
      return;
    }
    selDriver = id;
    openJob = undefined;
    preview = undefined;
    void refresh();
  });

  // ------------------------------------------------------------------ the refresh: one plan in, every chart and number from the layer
  const refresh = async (opts: { remount?: boolean } = {}): Promise<void> => {
    const token = ++renderToken;
    const keys = keysFor(scn(), planMoves());
    if (!keys) {
      preview = undefined;
      return;
    }
    const baseKeys = keysFor(scn(), moves)!;
    applyPlanFilter(keys);
    if (opts.remount) {
      charts.clear('board');
      charts.mount(tlHost, {
        type: 'heatMap', view: 'Stops', dims: ['Eta Slot', 'Driver Name'], measures: ['Map Status'], group: GROUP, filters: [{ field: 'Skill', values: ['Electrical', 'Gas', 'General'] }],
        rules: [
          { measure: 0, op: 'equals', value: 2, color: RED },
          { measure: 0, op: 'equals', value: 1, color: AMBER },
          { measure: 0, op: 'equals', value: 0, color: TEAL },
        ],
      }, 'board');
      charts.flush();
    }
    const [bt, pt, drivers, stops, vans] = await Promise.all([
      totalsFor(baseKeys),
      preview ? totalsFor(keys) : Promise.resolve(undefined),
      driversFor(keys),
      stopsFor(keys),
      vansFor(keys),
    ]);
    if (token !== renderToken) return;
    baseTotals = bt;
    previewTotals = pt;
    lastDrivers = drivers;
    lastStops = stops;
    lastVans = vans;
    if (lastCandsJob !== openJob) lastCands = [];
    drawMap();
    renderKpis();
    renderPreviewBar();
    renderDrivers();
    renderTrail();
    await renderSide(token);
  };

  const setPreview = async (m: Move | undefined): Promise<void> => {
    if (m && !keysFor(scn(), withMove(moves, m))) {
      toast('That driver is at the change limit (hand over up to 3, or swap 1 for 1).');
      return;
    }
    preview = m;
    if (m) openJob = m.job;
    await refresh();
  };

  const toast = (text: string): void => {
    const n = el('div', 'toast', text);
    document.body.append(n);
    setTimeout(() => n.remove(), 3200);
  };

  const pushUndo = (): void => {
    undo.push(clone({ scenario, moves, trail }));
    if (undo.length > 30) undo.shift();
  };

  const confirmMove = (): void => {
    if (!preview || !baseTotals || !previewTotals) return;
    pushUndo();
    const m = preview;
    const b = baseTotals;
    const p = previewTotals;
    moves = withMove(moves, m);
    trail.push({
      id: trailId++, at: Date.now(), status: 'proposed', move: m,
      title: `${m.label}: ${driverLabel(m.from)} → ${driverLabel(m.to)}`,
      detail: `Late jobs ${Math.round(b.late)} → ${Math.round(p.late)}, on time ${pct1(b.onTime)} → ${pct1(p.onTime)}, overtime ${gbp(b.otCost)} → ${gbp(p.otCost)}`,
    });
    preview = undefined;
    openJob = undefined;
    candCache = new Map();
    toast(`Reassigned ${m.label}. Sent for approval.`);
    void refresh();
  };

  const toggleJob = async (id: string, _label: string): Promise<void> => {
    openJob = openJob === id ? undefined : id;
    if (preview && preview.job !== id) preview = undefined;
    await refresh();
  };

  // ------------------------------------------------------------------ scenario controls
  const syncControls = (): void => {
    surgeBox.checked = scenario.surge;
    sick.value = scenario.sick ?? '';
  };
  const changeScenario = (next: Scenario): void => {
    pushUndo();
    const had = moves.length;
    scenario = next;
    selDriver = undefined;
    moves = [];
    preview = undefined;
    openJob = undefined;
    candCache = new Map();
    trail.push({
      id: trailId++, at: Date.now(), status: 'system', title: `Scenario: ${next.surge ? '+15% jobs' : 'normal volume'}${next.sick ? `, ${driverLabel(next.sick)} off sick` : ''}`,
      detail: had ? `${had} unconfirmed plan change${had > 1 ? 's' : ''} cleared; the day was re-planned from the layer.` : 'The day was re-planned from the layer.',
    });
    syncControls();
    void refresh();
  };
  surgeBox.addEventListener('change', () => changeScenario({ ...scenario, surge: surgeBox.checked }));
  sick.addEventListener('change', () => changeScenario({ ...scenario, sick: sick.value || null }));
  undoBtn.addEventListener('click', () => {
    const s = undo.pop();
    if (!s) return;
    scenario = s.scenario;
    moves = s.moves;
    trail = s.trail;
    preview = undefined;
    openJob = undefined;
    candCache = new Map();
    syncControls();
    void refresh();
  });
  xlsxBtn.addEventListener('click', () => {
    const rows: unknown[][] = lastStops
      .slice()
      .sort((a, b) => String(a['Driver ID']).localeCompare(String(b['Driver ID'])) || num(a, 'Stop ETA Minute') - num(b, 'Stop ETA Minute'))
      .map((r) => ['Job', r['Job Label'], r['Customer'], r['Town'], r['Skill'], r['Driver Name'], r['Window Label'], r['Eta Label'], num(r, 'Stop Late Minutes'), r['Status']]);
    for (const e of trail) rows.push(['Trail', e.title, e.detail, '', '', '', '', new Date(e.at).toISOString(), '', e.status]);
    const t = baseTotals;
    if (t) rows.unshift(['Summary', `On-time ${pct1(t.onTime)}`, `Late jobs ${Math.round(t.late)}`, `Overtime ${t.otHours.toFixed(1)} h`, `Overtime cost ${gbp(t.otCost)}`, '', '', '', '', '']);
    download(`dispatch-board-${scn()}.xlsx`, toXlsx({ columns: ['Type', 'Job / title', 'Customer / detail', 'Town', 'Skill', 'Driver', 'Window', 'ETA / time', 'Late min', 'Status'], rows }));
  });

  // ------------------------------------------------------------------ boot
  const base = await data.query('Routes', ['Driver ID', 'Driver Name'], ['Plan Jobs'], [{ field: 'Route Key', values: keysFor('S0-NONE', [])! }]);
  names = new Map(base.map((r) => [String(r['Driver ID']), String(r['Driver Name'])]));
  sick.append(Object.assign(document.createElement('option'), { value: '', textContent: 'Nobody' }));
  for (const id of DRIVER_IDS) sick.append(Object.assign(document.createElement('option'), { value: id, textContent: driverLabel(id) }));
  syncControls();
  await refresh({ remount: true });
  setTimeout(() => dmap.invalidate(), 300);
  window.addEventListener('resize', () => dmap.invalidate());
};
