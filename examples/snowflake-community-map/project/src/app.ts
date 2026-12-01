/**
 * The page: a full-screen map, a Data Superheroes / User Groups toggle, a side panel with three
 * figures, region chips, a search and a list, and a card for whatever was clicked. Everything is read
 * once at boot (the two tables are small); filters, search and distances run here.
 */

import astratoLogo from './assets/astrato-logo.webp';
import { chapterUrl } from './chapters';
import { BEARS, GROUP_AREAS, HERO_REGIONS, LOCAL_KM, NEARBY_KM, type Mode } from './config';
import { heroesNear, km, nearestGroup, type Data, type Group, type Hero } from './data';
import { createMapView, type Kind } from './map';
import { startSnow } from './snow';
import { buildSteps } from './story';

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

const ICON_HERO =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l8 3v6.2c0 4.7-3.2 8.3-8 9.8-4.8-1.5-8-5.1-8-9.8V5.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M13 7l-4 6h3l-1 4 4-6h-3z" fill="currentColor"/></svg>';
const ICON_GROUP =
  '<svg viewBox="-12 -12 24 24" aria-hidden="true"><g stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"><path d="M0-10V10M-8.7-5L8.7 5M-8.7 5L8.7-5"/></g></svg>';

interface State {
  mode: Mode;
  /** `all`, or a hero region code, or a user-group area. */
  chip: string;
  query: string;
  selected?: { kind: Kind; id: string };
}

const countUp = (el: HTMLElement, to: number, suffix: string, reduceMotion: boolean): void => {
  const from = Number(el.dataset.value ?? 0);
  el.dataset.value = String(to);
  if (reduceMotion || from === to) {
    el.textContent = `${to.toLocaleString('en-GB')}${suffix}`;
    return;
  }
  const start = performance.now();
  const step = (now: number): void => {
    const t = Math.min(1, (now - start) / 700);
    const eased = 1 - (1 - t) ** 3;
    el.textContent = `${Math.round(from + (to - from) * eased).toLocaleString('en-GB')}${suffix}`;
    if (t < 1 && el.dataset.value === String(to)) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};

export const runApp = (data: Data): void => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.getElementById('app')!;
  root.innerHTML = `
    <div class="shell" data-mode="heroes">
      <div class="map" id="map" role="application" aria-label="Map of Data Superheroes and Snowflake User Groups"></div>
      <canvas class="snow" aria-hidden="true"></canvas>
      <header class="bar">
        <span class="logo logo-text">Data Superheroes &amp; Community Map</span>
        <div class="end">
        <button class="play" id="play" type="button" aria-label="Play the story"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg><span>Play story</span></button>
        <div class="toggle" role="tablist" aria-label="Show">
          <span class="thumb" aria-hidden="true"></span>
          <button role="tab" id="tab-heroes" data-mode="heroes" aria-selected="true">${ICON_HERO}<span>Data Superheroes</span></button>
          <button role="tab" id="tab-groups" data-mode="groups" aria-selected="false" tabindex="-1">${ICON_GROUP}<span>User Groups</span></button>
        </div>
        <button class="theme" id="theme" type="button" aria-label="Switch to dark mode" title="Light / dark"><svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/></g></svg><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg></button>
        </div>
      </header>
      <aside class="panel" aria-label="Find your local Data Superhero">
        <h1 class="title"><span id="title-main">Find your local Data Superhero</span></h1>
        <div class="kpis">
          <div class="kpi"><b id="k0">0</b><span id="l0"></span></div>
          <div class="kpi"><b id="k1">0</b><span id="l1"></span></div>
          <div class="kpi"><b id="k2">0</b><span id="l2"></span></div>
        </div>
        <div class="chips" id="chips" role="group" aria-label="Region"></div>
        <div class="search">
          <input id="q" type="search" placeholder="Search a city, country or name" autocomplete="off" aria-label="Search" />
          <button id="near" type="button" title="Use my location">Near me</button>
        </div>
        <ul class="list" id="list"></ul>
        <p class="note" id="note" role="status"></p>
      </aside>
      <button class="fold" id="fold" type="button" aria-label="Hide the list" aria-expanded="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <section class="card" id="card" hidden aria-live="polite"></section>
      <section class="story" id="story" hidden aria-label="Story"></section>
      <a class="powered" href="https://astrato.io" target="_blank" rel="noopener noreferrer"><span>Powered by</span><img src="${astratoLogo}" alt="Astrato" width="240" height="67" /></a>
    </div>`;

  const $ = <T extends HTMLElement>(selector: string): T => root.querySelector<T>(selector)!;
  const shell = $<HTMLElement>('.shell');
  const chipsEl = $<HTMLElement>('#chips');
  const listEl = $<HTMLUListElement>('#list');
  const cardEl = $<HTMLElement>('#card');
  const noteEl = $<HTMLElement>('#note');
  const queryEl = $<HTMLInputElement>('#q');
  const view = createMapView($('#map'), reduceMotion);
  startSnow($<HTMLCanvasElement>('.snow'), reduceMotion);

  const state: State = { mode: new URLSearchParams(location.search).get('mode') === 'groups' ? 'groups' : 'heroes', chip: 'all', query: '' };
  const heroById = new Map(data.heroes.map((h) => [h.id, h]));
  const groupById = new Map(data.groups.map((g) => [g.id, g]));
  const nearest = new Map(data.heroes.map((h) => [h.id, nearestGroup(h.lat, h.lon, data.groups)]));

  const matches = (text: string): boolean => text.toLowerCase().includes(state.query.trim().toLowerCase());
  const visibleHeroes = (): Hero[] =>
    data.heroes.filter((h) => {
      if (state.chip !== 'all' && h.region !== state.chip) return false;
      const near = nearest.get(h.id)?.group;
      return !state.query || matches(`${h.name} ${h.company} ${h.jobTitle} ${h.city} ${h.country} ${HERO_REGIONS[h.region] ?? h.region} ${near?.city ?? ''}`);
    });
  const visibleGroups = (): Group[] =>
    data.groups.filter((g) => (state.chip === 'all' || g.area === state.chip) && (!state.query || matches(`${g.name} ${g.city} ${g.country}`)));

  const renderChips = (): void => {
    const options: [string, string][] =
      state.mode === 'heroes'
        ? [['all', 'All'], ...Object.entries(HERO_REGIONS).filter(([code]) => data.heroes.some((h) => h.region === code))]
        : [['all', 'All'], ...GROUP_AREAS.map((a): [string, string] => [a, a])];
    chipsEl.innerHTML = options
      .map(([value, label]) => `<button type="button" class="chip" data-chip="${escapeHtml(value)}" aria-pressed="${value === state.chip}">${escapeHtml(label)}</button>`)
      .join('');
  };

  const renderKpis = (heroes: readonly Hero[], groups: readonly Group[]): void => {
    const set = (i: number, value: number, label: string, suffix = ''): void => {
      countUp($<HTMLElement>(`#k${i}`), value, suffix, reduceMotion);
      $<HTMLElement>(`#l${i}`).textContent = label;
    };
    if (state.mode === 'heroes') {
      const covered = heroes.filter((h) => (nearest.get(h.id)?.km ?? Infinity) <= LOCAL_KM).length;
      set(0, heroes.length, 'Data Superheroes');
      set(1, new Set(heroes.map((h) => h.region)).size, 'Regions');
      set(2, heroes.length ? Math.round((covered / heroes.length) * 100) : 0, `Within ${LOCAL_KM} km of a group`, '%');
    } else {
      const localHeroes = data.heroes.filter((h) => groups.some((g) => km(g.lat, g.lon, h.lat, h.lon) <= LOCAL_KM)).length;
      set(0, groups.length, 'User Groups');
      set(1, new Set(groups.map((g) => g.country)).size, 'Countries');
      set(2, localHeroes, `Heroes within ${LOCAL_KM} km`);
    }
  };

  const renderList = (heroes: readonly Hero[], groups: readonly Group[]): void => {
    const rows =
      state.mode === 'heroes'
        ? heroes.slice(0, 250).map((h) => {
            const near = nearest.get(h.id);
            return `<li><button type="button" data-kind="hero" data-id="${escapeHtml(h.id)}" aria-pressed="${state.selected?.id === h.id}">
              <span class="dot hero"></span><span class="who"><b>${escapeHtml(h.name)}</b><small>${escapeHtml([h.jobTitle, h.company].filter(Boolean).join(' · ') || (HERO_REGIONS[h.region] ?? h.region))}</small></span>
              <span class="aside">${near ? `${escapeHtml(near.group.city)} · ${Math.round(near.km).toLocaleString('en-GB')} km` : ''}</span></button></li>`;
          })
        : groups.map((g) => {
            const bear = BEARS[g.name] ? '<span class="has-bear" title="Has a polar bear on the map">bear</span>' : '';
            return `<li><button type="button" data-kind="group" data-id="${escapeHtml(g.id)}" aria-pressed="${state.selected?.id === g.id}">
              <span class="dot group"></span><span class="who"><b>${escapeHtml(g.city)}</b><small>${escapeHtml(g.country)}</small></span>${bear}</button></li>`;
          });
    listEl.innerHTML = rows.join('');
    const total = state.mode === 'heroes' ? heroes.length : groups.length;
    noteEl.textContent = total === 0 ? 'No match. Try another spelling, or clear the filter.' : state.mode === 'heroes' && total > 250 ? `Showing the first 250 of ${total}.` : '';
  };

  const renderCard = (): void => {
    const sel = state.selected;
    if (!sel) {
      cardEl.hidden = true;
      cardEl.innerHTML = '';
      return;
    }
    let body = '';
    if (sel.kind === 'group') {
      const g = groupById.get(sel.id);
      if (!g) return;
      const near = heroesNear(g, data.heroes, NEARBY_KM);
      const bear = BEARS[g.name];
      body = `<p class="eyebrow">Snowflake User Group</p><h2>${escapeHtml(g.city)}</h2>
        <p class="sub">${escapeHtml(g.name)} · ${escapeHtml(g.country)}</p>
        <p class="big"><b>${near.length}</b> Data Superhero${near.length === 1 ? '' : 'es'} within ${NEARBY_KM} km</p>
        ${near.length ? `<ul class="near">${near.slice(0, 6).map((e) => `<li><button type="button" data-kind="hero" data-id="${escapeHtml(e.hero.id)}">${escapeHtml(e.hero.name)}<small>${Math.round(e.km)} km</small></button></li>`).join('')}</ul>` : '<p class="sub">No sampled hero nearby yet. Be the first.</p>'}
        <p class="sub"><a class="link small" href="${escapeHtml(chapterUrl(g.name))}" target="_blank" rel="noopener noreferrer">Chapter page</a></p>
        ${bear ? `<p class="sub bear-line">${escapeHtml(bear.alt)}.</p>` : ''}`;
    } else {
      const h = heroById.get(sel.id);
      if (!h) return;
      const near = nearest.get(h.id);
      body = `<p class="eyebrow">Data Superhero</p><h2>${escapeHtml(h.name)}</h2>
        <p class="sub">${escapeHtml([h.jobTitle, h.company].filter(Boolean).join(' at '))}</p>
        <p class="sub">${escapeHtml([h.city, h.country].filter(Boolean).join(', ') || (HERO_REGIONS[h.region] ?? h.region))}</p>
        ${h.linkedin ? `<p class="sub"><a class="link small" href="${escapeHtml(h.linkedin)}" target="_blank" rel="noopener noreferrer">LinkedIn profile</a></p>` : ''}
        ${near ? `<p class="big">Nearest user group <button type="button" class="link" data-kind="group" data-id="${escapeHtml(near.group.id)}">${escapeHtml(near.group.city)}</button> <small>${Math.round(near.km).toLocaleString('en-GB')} km away</small></p>
          <p class="sub">${near.km <= LOCAL_KM ? 'A local group is on the doorstep.' : `No group within ${LOCAL_KM} km. Time to start one?`}</p>` : ''}`;
    }
    cardEl.innerHTML = `<button type="button" class="close" aria-label="Close">×</button>${body}`;
    cardEl.hidden = false;
    cardEl.classList.remove('in');
    void cardEl.offsetWidth;
    cardEl.classList.add('in');
  };

  const refresh = (opts: { animate?: boolean; fit?: boolean; still?: boolean } = {}): void => {
    const heroes = state.mode === 'heroes' ? visibleHeroes() : [];
    const groups = state.mode === 'groups' ? visibleGroups() : data.groups;
    view.show(state.mode, heroes, groups, opts.animate ?? false);
    view.setBears(groups);
    renderKpis(heroes, groups);
    renderList(heroes, state.mode === 'groups' ? groups : []);
    if (opts.fit) view.fit(state.mode === 'heroes' ? heroes.map((h) => [h.lat, h.lon] as const) : groups.map((g) => [g.lat, g.lon] as const), !opts.still);
  };

  const select = (kind: Kind, id: string, fly = true): void => {
    state.selected = { kind, id };
    const item = kind === 'group' ? groupById.get(id) : heroById.get(id);
    if (!item) return;
    view.select(kind, id, item.lat, item.lon);
    if (fly) view.flyTo(item.lat, item.lon, kind === 'group' ? 5.5 : 6);
    renderCard();
    listEl.querySelectorAll<HTMLElement>('button[data-id]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === id && b.dataset.kind === kind)));
    listEl.querySelector<HTMLElement>(`button[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
  };

  const clearSelection = (): void => {
    state.selected = undefined;
    view.select('hero', undefined);
    renderCard();
    listEl.querySelectorAll('button[aria-pressed="true"]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  };

  const setMode = (mode: Mode, first = false): void => {
    state.mode = mode;
    state.chip = 'all';
    state.query = '';
    queryEl.value = '';
    shell.dataset.mode = mode;
    shell.querySelectorAll<HTMLButtonElement>('.toggle [role="tab"]').forEach((tab) => {
      const on = tab.dataset.mode === mode;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    });
    $<HTMLElement>('#title-main').textContent = mode === 'heroes' ? 'Find your local Data Superhero' : 'Find your local User Group';
    queryEl.placeholder = mode === 'heroes' ? 'Search a name, company or city' : 'Search a city or country';
    state.selected = undefined;
    view.select('hero', undefined);
    renderCard();
    renderChips();
    if (first) {
      refresh({ animate: true, fit: true, still: true });
    } else {
      view.swap(() => refresh({ animate: true, fit: true }));
    }
  };

  view.onPick((kind, id) => select(kind, id));

  root.querySelector('.toggle')!.addEventListener('click', (event) => {
    const tab = (event.target as HTMLElement).closest<HTMLButtonElement>('[role="tab"]');
    if (tab && storyOn) exitStory();
    if (tab && tab.dataset.mode !== state.mode) setMode(tab.dataset.mode as Mode);
  });
  root.querySelector('.toggle')!.addEventListener('keydown', (event) => {
    const key = (event as KeyboardEvent).key;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
    const next: Mode = state.mode === 'heroes' ? 'groups' : 'heroes';
    setMode(next);
    root.querySelector<HTMLButtonElement>(`#tab-${next}`)!.focus();
  });
  chipsEl.addEventListener('click', (event) => {
    const chip = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-chip]');
    if (!chip) return;
    state.chip = chip.dataset.chip!;
    chipsEl.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
    clearSelection();
    refresh({ fit: true });
  });
  queryEl.addEventListener('input', () => {
    state.query = queryEl.value;
    refresh();
  });
  queryEl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') refresh({ fit: true });
  });
  const pick = (event: Event): void => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-kind]');
    if (button) select(button.dataset.kind as Kind, button.dataset.id!);
  };
  listEl.addEventListener('click', pick);
  cardEl.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('.close')) clearSelection();
    else pick(event);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && storyOn) exitStory();
    else if (event.key === 'Escape' && state.selected) clearSelection();
  });
  window.addEventListener('resize', () => view.invalidate());
  $<HTMLButtonElement>('#fold').addEventListener('click', (event) => {
    const closed = shell.dataset.panel !== 'closed';
    shell.dataset.panel = closed ? 'closed' : 'open';
    const button = event.currentTarget as HTMLButtonElement;
    button.setAttribute('aria-expanded', String(!closed));
    button.setAttribute('aria-label', closed ? 'Show the list' : 'Hide the list');
  });

  $<HTMLButtonElement>('#near').addEventListener('click', () => {
    if (!navigator.geolocation) {
      noteEl.textContent = 'Your browser cannot share a location.';
      return;
    }
    noteEl.textContent = 'Looking for you…';
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        noteEl.textContent = '';
        if (state.mode === 'groups') {
          const found = nearestGroup(coords.latitude, coords.longitude, visibleGroups());
          if (found) select('group', found.group.id);
        } else {
          let best: Hero | undefined;
          let bestKm = Infinity;
          for (const h of visibleHeroes()) {
            const d = km(coords.latitude, coords.longitude, h.lat, h.lon);
            if (d < bestKm) [best, bestKm] = [h, d];
          }
          if (best) select('hero', best.id);
        }
      },
      () => {
        noteEl.textContent = 'Location is blocked. Search for your city instead.';
      },
      { timeout: 8000 },
    );
  });

  // Light is the default; the choice is remembered where storage is allowed.
  const THEME_KEY = 'dsh-theme';
  const setTheme = (theme: 'light' | 'dark'): void => {
    shell.dataset.theme = theme;
    $<HTMLButtonElement>('#theme').setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage can be blocked; the page works without it.
    }
  };
  let savedTheme: string | null = null;
  try {
    savedTheme = localStorage.getItem(THEME_KEY);
  } catch {
    savedTheme = null;
  }
  setTheme(savedTheme === 'dark' ? 'dark' : 'light');
  $<HTMLButtonElement>('#theme').addEventListener('click', () => setTheme(shell.dataset.theme === 'dark' ? 'light' : 'dark'));

  // ---- story mode: the data as a slideshow (steps are built in story.ts from what was read) ----
  const STEP_MS = 8000;
  const steps = buildSteps(data);
  const storyEl = $<HTMLElement>('#story');
  const svg = (path: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
  const ICON = {
    play: svg('<path d="M8 5v14l11-7z" fill="currentColor"/>'),
    pause: svg('<path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/>'),
    prev: svg('<path d="M7 5v14M19 5l-9 7 9 7z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
    next: svg('<path d="M17 5v14M5 5l9 7-9 7z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
    loop: svg('<path d="M17 2l4 4-4 4M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 01-3 3H3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
    replay: svg('<path d="M4 12a8 8 0 108-8M4 4v5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  };
  let storyOn = false;
  let looping = true;
  let playing = false;
  let at = 0;
  let timer: number | undefined;
  let startedAt = 0;
  let remaining = STEP_MS;

  const renderStory = (): void => {
    const step = steps[at]!;
    const last = at === steps.length - 1;
    const bars = steps
      .map((_, i) => `<button type="button" data-seek="${i}" class="${i < at ? 'done' : i === at ? 'now' : ''}" aria-label="Step ${i + 1}"></button>`)
      .join('');
    storyEl.innerHTML = `<div class="copy"><div class="row"><div class="stat">${escapeHtml(step.stat ?? '')}</div><div>
        <p class="eyebrow">${escapeHtml(step.eyebrow)}</p><h2>${escapeHtml(step.title)}</h2><p>${escapeHtml(step.text)}</p></div></div></div>
      <div class="bars" style="--dur:${STEP_MS}ms;--run:${playing ? 'running' : 'paused'}">${bars}</div>
      <div class="ctl"><div class="left">
        <button type="button" data-act="prev" aria-label="Previous">${ICON.prev}</button>
        <button type="button" class="main" data-act="toggle" aria-label="${playing ? 'Pause' : last ? 'Play again' : 'Play'}">${playing ? ICON.pause : last && !playing && at === steps.length - 1 && remaining <= 0 ? ICON.replay : ICON.play}</button>
        <button type="button" data-act="next" aria-label="Next">${ICON.next}</button>
        <button type="button" data-act="loop" aria-pressed="${looping}" aria-label="Loop the story" title="Loop">${ICON.loop}</button></div>
        <span class="count">${at + 1} / ${steps.length}</span>
        <button type="button" class="exit" data-act="exit">Exit story</button></div>`;
    storyEl.classList.remove('in');
    void storyEl.offsetWidth;
    storyEl.classList.add('in');
  };

  const schedule = (ms: number): void => {
    window.clearTimeout(timer);
    startedAt = performance.now();
    remaining = ms;
    timer = window.setTimeout(() => {
      remaining = 0;
      if (at < steps.length - 1) go(at + 1);
      else if (looping) go(0);
      else {
        playing = false;
        renderStory();
      }
    }, ms);
  };

  const go = (index: number): void => {
    at = Math.max(0, Math.min(steps.length - 1, index));
    const step = steps[at]!;
    window.clearTimeout(timer);
    state.selected = undefined;
    const modeChanged = step.mode !== state.mode;
    if (modeChanged) setMode(step.mode);
    // setMode reset the chip; the swap it started reads the chip when it runs, so set it now.
    state.chip = step.chip;
    state.query = '';
    renderChips();
    if (!modeChanged) refresh();
    renderStory();
    window.setTimeout(() => {
      if (!storyOn || steps[at] !== step) return;
      const g = step.ring ? groupById.get(step.ring) : undefined;
      view.select('group', g?.id, g?.lat, g?.lon);
      if (step.camera.kind === 'fit') view.fit(step.camera.points, true, step.camera.maxZoom ?? 5);
      else view.flyTo(step.camera.lat, step.camera.lon, step.camera.zoom);
    }, modeChanged && !reduceMotion ? 520 : 0);
    if (playing) schedule(STEP_MS);
    else remaining = STEP_MS;
  };

  const toggleStory = (): void => {
    if (!playing && at === steps.length - 1 && remaining <= 0) {
      playing = true;
      go(0);
      return;
    }
    playing = !playing;
    if (playing) schedule(remaining > 0 ? remaining : STEP_MS);
    else {
      window.clearTimeout(timer);
      remaining = Math.max(300, remaining - (performance.now() - startedAt));
    }
    storyEl.querySelector<HTMLElement>('.bars')?.style.setProperty('--run', playing ? 'running' : 'paused');
    const main = storyEl.querySelector<HTMLElement>('[data-act="toggle"]');
    if (main) {
      main.innerHTML = playing ? ICON.pause : ICON.play;
      main.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    }
  };

  const startStory = (): void => {
    if (storyOn || steps.length === 0) return;
    storyOn = true;
    playing = true;
    clearSelection();
    shell.dataset.story = 'on';
    storyEl.hidden = false;
    go(0);
  };

  function exitStory(): void {
    storyOn = false;
    playing = false;
    window.clearTimeout(timer);
    shell.dataset.story = 'off';
    storyEl.hidden = true;
    storyEl.innerHTML = '';
    view.select('hero', undefined);
    state.chip = 'all';
    renderChips();
    refresh({ fit: true });
  }

  $<HTMLButtonElement>('#play').addEventListener('click', startStory);
  storyEl.addEventListener('click', (event) => {
    const el = (event.target as HTMLElement).closest<HTMLElement>('[data-act],[data-seek]');
    if (!el) return;
    if (el.dataset.seek !== undefined) go(Number(el.dataset.seek));
    else if (el.dataset.act === 'prev') go(looping && at === 0 ? steps.length - 1 : at - 1);
    else if (el.dataset.act === 'next') go(looping && at === steps.length - 1 ? 0 : at + 1);
    else if (el.dataset.act === 'loop') {
      looping = !looping;
      el.setAttribute('aria-pressed', String(looping));
    }
    else if (el.dataset.act === 'toggle') toggleStory();
    else if (el.dataset.act === 'exit') exitStory();
  });
  document.addEventListener('keydown', (event) => {
    if (!storyOn || (event.target as HTMLElement).closest('input')) return;
    if (event.key === 'ArrowRight') go(looping && at === steps.length - 1 ? 0 : at + 1);
    else if (event.key === 'ArrowLeft') go(looping && at === 0 ? steps.length - 1 : at - 1);
    else if (event.key === ' ' && !(event.target as HTMLElement).closest('button')) {
      event.preventDefault();
      toggleStory();
    }
  });

  setMode(state.mode, true);
};
