/** Pick Rush (dummy data): a personal coach for pickers, and a supervisor view that reads the same numbers. */

import { createCharts } from './charts';
import { renderFloor, renderPlan } from './floor';
import { createData, loadCatalog, type AstratoApp } from './layer';
import { renderToday, renderTomorrow, renderWins } from './me';
import { by, chip, download, el, num, select, toast, type Ctx, type Picker } from './ui';
import { toXlsx, type Table } from './xlsx';

type Role = 'me' | 'sup';
type Tab = 'today' | 'tomorrow' | 'wins' | 'floor' | 'plan';
const TABS: Record<Role, [Tab, string][]> = {
  me: [['today', 'Today'], ['tomorrow', 'Tomorrow'], ['wins', 'My wins']],
  sup: [['floor', 'Floor'], ['plan', 'Plan']],
};
const TITLES: Record<Tab, [string, string]> = {
  today: ['Your shift, your pace', 'You against your own best. Nobody else is on this page.'],
  tomorrow: ['Ready for tomorrow', 'Tough aisles, the shortest route and a plan before you clock in'],
  wins: ['Your wins', 'Small, fair and private'],
  floor: ['Floor control', 'Team pace, aisle trouble and shift swaps'],
  plan: ['Tomorrow’s plan', 'Test a volume spike and decide the cover'],
};
const PROMPT =
  'Build me a warehouse pick-coaching app for shop-floor pickers. Not a leaderboard: show each picker their own pace against their personal best, tomorrow’s forecast of tough aisles, and the shortest route before their shift. Give out small private badges that are fair across zones. Add a supervisor view with shift-swap approvals, blocked-aisle flags and a what-if for +20% volume. Pick rate and accuracy must come from one semantic layer so managers and pickers see identical numbers.';

export const runApp = async (app: AstratoApp, root: HTMLElement): Promise<void> => {
  const catalog = await loadCatalog(app);
  const data = createData(app, catalog);
  const charts = createCharts(app, catalog);

  const [who, zones] = await Promise.all([
    data.query('Picks', ['Picker', 'Shift', 'Team Lead'], ['Lines Picked']),
    data.query('Picks', ['Picker', 'Zone'], ['Lines Picked']),
  ]);
  const pickers: Picker[] = by(who, (r) => String(r['Picker'])).map((r) => {
    const mine = zones.filter((z) => z['Picker'] === r['Picker']).sort((a, b) => num(b, 'Lines Picked') - num(a, 'Lines Picked'));
    return { name: String(r['Picker']), shift: String(r['Shift']), lead: String(r['Team Lead']), zone: String(mine[0]?.['Zone'] ?? 'Ambient Fast') };
  });
  let me = pickers.find((p) => p.name === 'Maya Hughes') ?? pickers[0]!;
  const state: Ctx['state'] = { shift: 'All', scenario: 0, zone: me.zone };
  let role: Role = 'me';
  let tab: Tab = 'today';
  let exportTable: (() => Promise<Table>) | undefined;
  let render = 0;

  // ---------------------------------------------------------------- shell
  root.replaceChildren();
  const header = el('header', 'top');
  const brand = el('div', 'brand');
  brand.innerHTML =
    '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#f25c1f"/><path d="M9 9l7 7-7 7M17 9l7 7-7 7" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="wm">Pick<b>Rush</b></span>';
  const roles = el('div', 'roles');
  const roleButtons = (['me', 'sup'] as const).map((r) => {
    const b = el('button', 'role', r === 'me' ? 'Picker' : 'Supervisor');
    b.addEventListener('click', () => {
      role = r;
      tab = TABS[r][0]![0];
      void draw();
    });
    roles.append(b);
    return [r, b] as const;
  });
  const nav = el('nav', 'tabs');
  const exportBtn = el('button', 'btn light', 'Export to Excel');
  exportBtn.addEventListener('click', async () => {
    if (!exportTable) return;
    download(`pick-rush-${tab}.xlsx`, toXlsx(await exportTable()));
    toast('Excel file downloaded');
  });

  // The prompt that could have built this app, shown on hover or focus (and on tap).
  const tip = el('div', 'tip');
  const tipBtn = el('button', 'tip-btn', 'How was this built?');
  tipBtn.setAttribute('aria-describedby', 'prompt-tip');
  const tipBody = el('div', 'tip-body');
  tipBody.id = 'prompt-tip';
  tipBody.setAttribute('role', 'tooltip');
  tipBody.append(el('strong', undefined, 'A prompt that could have built this'), el('p', undefined, PROMPT));
  tipBtn.addEventListener('click', () => tip.classList.toggle('open'));
  tip.append(tipBtn, tipBody);

  const top = el('div', 'top-row');
  top.append(brand, roles, tip, exportBtn);
  header.append(top, nav);

  const hero = el('div', 'hero');
  const title = el('h1');
  const sub = el('p');
  const who2 = el('div', 'who');
  hero.append(el('div', 'hero-text'), who2);
  hero.firstElementChild!.append(title, sub);
  const page = el('main', 'page');
  root.append(header, hero, page);

  const ctx: Ctx = {
    data, charts, page, pickers, get me() { return me; }, state,
    setExport: (fn) => {
      exportTable = fn;
    },
    go: (to) => {
      tab = to as Tab;
      void draw();
    },
    redraw: () => void draw(),
    stale: () => false,
  };

  const drawWho = (): void => {
    who2.replaceChildren();
    if (role === 'me') {
      who2.append(
        select('Viewing as', pickers.map((p) => p.name), me.name, (v) => {
          me = pickers.find((p) => p.name === v) ?? me;
          state.zone = me.zone;
          void draw();
        }),
        el('span', 'hint', 'Demo switch. In a live build you only ever see yourself.'),
      );
    } else {
      who2.append(el('span', 'hint', `Team leads: ${[...new Set(pickers.map((p) => p.lead))].join(', ')}`));
    }
  };

  async function draw(): Promise<void> {
    const mine = ++render;
    for (const id of ['today', 'tomorrow', 'wins', 'floor', 'plan']) charts.clear(id);
    for (const [r, b] of roleButtons) b.classList.toggle('on', r === role);
    nav.replaceChildren();
    for (const [id, label] of TABS[role]) {
      const b = el('button', `tab${id === tab ? ' on' : ''}`, label);
      b.addEventListener('click', () => {
        tab = id;
        void draw();
      });
      nav.append(b);
    }
    title.textContent = TITLES[tab][0];
    sub.textContent = TITLES[tab][1];
    drawWho();
    exportTable = undefined;
    const stage = el('div', 'stage');
    const mineCtx: Ctx = { ...ctx, page: stage, me, stale: () => mine !== render };
    page.replaceChildren(stage);
    try {
      if (tab === 'floor') await renderFloor(mineCtx);
      else if (tab === 'plan') await renderPlan(mineCtx);
      else if (tab === 'today') await renderToday(mineCtx);
      else if (tab === 'tomorrow') await renderTomorrow(mineCtx);
      else await renderWins(mineCtx);
      if (mine !== render) return;
      charts.flush();
    } catch (error) {
      console.error(error);
      if (mine === render) page.replaceChildren(el('p', 'chart-error', `This page could not load: ${error instanceof Error ? error.message : String(error)}`));
    }
  }

  void chip;
  await draw();
};
