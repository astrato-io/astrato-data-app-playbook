// Copied unchanged from kit/ui/controls.js: edit it there, then copy it here.
// kit/ui/controls.js: no browser-default tooltips or datalist popups.
//
// Copy unchanged into the app (src/ui/controls.js) and import it once, next to controls.css:
//
//   import './ui/controls.css';
//   import './ui/controls.js';
//
// Importing it is enough. Keep writing `title` as usual (in markup, `el.title = …`, or set by a
// library): every title attribute on an HTML element, now or added later, is moved to
// `data-tip` and shown as a styled .ui-tip on hover and keyboard focus. The text stays available
// to screen readers: as aria-label on an element with no text of its own, as aria-description
// otherwise. Every <input list="…"> gets a styled .ui-list instead of the browser's datalist
// popup; picking a suggestion sets the value and fires `input` and `change`, as the native one does.
//
// The smoke test (kit/verify/smoke.mjs) fails an app that still shows a native title tooltip, a
// default-styled <select> or a datalist popup, so import this before running it.
//
// No dependencies. Verified in Chrome 156, 2026-12.

const OBSERVED = new WeakSet();
const DELAY_MS = 350;   // first tooltip after hovering
const WARM_MS = 600;    // a second tooltip within this window shows at once
const GAP = 8;          // px between the element and the tooltip

let tip;
let current;            // element whose tooltip is shown or pending
let timer;
let lastHidden = 0;

function tipNode() {
  if (tip?.isConnected) return tip;
  tip = document.createElement('div');
  tip.className = 'ui-tip';
  tip.id = 'ui-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.append(tip);
  return tip;
}

/** Move one element's title to data-tip. */
function adopt(el) {
  if (!(el instanceof HTMLElement) || !el.hasAttribute('title')) return;
  const text = el.getAttribute('title').trim();
  el.removeAttribute('title');
  if (!text) { delete el.dataset.tip; return; }
  el.dataset.tip = text;
  const ownName = el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby') || el.textContent.trim();
  if (!ownName || el.dataset.tipLabel === '1') {
    el.setAttribute('aria-label', text);
    el.dataset.tipLabel = '1';
  } else {
    el.setAttribute('aria-description', text);
  }
  if (el === current && !tipNode().hidden) tipNode().textContent = text;
}

function adoptAll(root) {
  if (root instanceof HTMLElement) adopt(root);
  root.querySelectorAll?.('[title]').forEach(adopt);
  root.querySelectorAll?.('input[list]').forEach(adoptList);
}

function place(el) {
  const t = tipNode();
  const r = el.getBoundingClientRect();
  const w = t.offsetWidth;
  const h = t.offsetHeight;
  let top = r.top - h - GAP;
  if (top < 4) top = r.bottom + GAP;
  const left = Math.min(Math.max(4, r.left + r.width / 2 - w / 2), innerWidth - w - 4);
  t.style.translate = `${Math.round(left)}px ${Math.round(top)}px`;
}

function show(el) {
  const t = tipNode();
  current = el;
  t.textContent = el.dataset.tip;
  t.hidden = false;
  place(el);
  requestAnimationFrame(() => { if (current === el) t.setAttribute('data-show', ''); });
}

function hide() {
  clearTimeout(timer);
  if (!current) return;
  current = undefined;
  const t = tipNode();
  t.removeAttribute('data-show');
  t.hidden = true;
  lastHidden = performance.now();
}

function arm(el) {
  if (el === current) return;
  hide();
  current = el;
  const wait = performance.now() - lastHidden < WARM_MS ? 0 : DELAY_MS;
  timer = setTimeout(() => { if (current === el && el.isConnected && el.dataset.tip) show(el); }, wait);
}

const tipTarget = (node) => (node instanceof Element ? node.closest('[data-tip]') : null);

// ------------------------------------------------------------------ datalist replacement

let list;
let listInput;
let active = -1;

function listNode() {
  if (list?.isConnected) return list;
  list = document.createElement('ul');
  list.className = 'ui-list';
  list.id = 'ui-list';
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  list.addEventListener('pointerdown', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    e.preventDefault();          // keep focus in the input
    choose(li.dataset.value);
  });
  document.body.append(list);
  return list;
}

/** Take over one <input list="…">: the browser's popup is never shown. */
function adoptList(input) {
  const id = input.getAttribute('list');
  if (!id) return;
  input.dataset.list = id;
  input.removeAttribute('list');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'ui-list');
  input.setAttribute('aria-expanded', 'false');
  if (!input.hasAttribute('autocomplete')) input.setAttribute('autocomplete', 'off');
}

function options(input) {
  const source = document.getElementById(input.dataset.list);
  if (!source) return [];
  const q = input.value.trim().toLowerCase();
  const seen = new Set();
  const out = [];
  for (const o of source.querySelectorAll('option')) {
    const value = o.value || o.textContent;
    const label = o.label && o.label !== value ? `${value} · ${o.label}` : value;
    if (!value || seen.has(value)) continue;
    if (q && !label.toLowerCase().includes(q)) continue;
    seen.add(value);
    out.push({ value, label });
    if (out.length >= 200) break;
  }
  return out;
}

function openList(input) {
  const items = options(input);
  const l = listNode();
  listInput = input;
  active = -1;
  if (!items.length || (items.length === 1 && items[0].value === input.value)) { closeList(); return; }
  l.replaceChildren(...items.map((it, i) => {
    const li = document.createElement('li');
    li.id = `ui-list-${i}`;
    li.setAttribute('role', 'option');
    li.dataset.value = it.value;
    li.textContent = it.label;
    return li;
  }));
  const r = input.getBoundingClientRect();
  l.style.minWidth = `${Math.round(r.width)}px`;
  l.style.maxWidth = `${Math.max(Math.round(r.width), 360)}px`;
  l.hidden = false;
  const below = innerHeight - r.bottom;
  const top = below < l.offsetHeight + GAP && r.top > below ? r.top - l.offsetHeight - 4 : r.bottom + 4;
  l.style.left = `${Math.round(Math.min(r.left, innerWidth - l.offsetWidth - 4))}px`;
  l.style.top = `${Math.round(top)}px`;
  input.setAttribute('aria-expanded', 'true');
}

function closeList() {
  if (!list || list.hidden) return;
  list.hidden = true;
  listInput?.setAttribute('aria-expanded', 'false');
  listInput?.removeAttribute('aria-activedescendant');
  active = -1;
}

function highlight(i) {
  const items = listNode().children;
  if (!items.length) return;
  active = (i + items.length) % items.length;
  [...items].forEach((li, n) => li.setAttribute('aria-selected', String(n === active)));
  items[active].scrollIntoView({ block: 'nearest' });
  listInput.setAttribute('aria-activedescendant', items[active].id);
}

function choose(value) {
  const input = listInput;
  closeList();
  if (!input) return;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

const listTarget = (node) => (node instanceof HTMLInputElement && node.dataset.list ? node : null);

// ------------------------------------------------------------------ install

function install() {
  if (OBSERVED.has(document)) return;
  OBSERVED.add(document);
  adoptAll(document.body);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') {
        if (r.attributeName === 'title') adopt(r.target);
        else if (r.attributeName === 'list' && r.target instanceof HTMLInputElement) adoptList(r.target);
      } else {
        r.addedNodes.forEach((n) => { if (n.nodeType === 1) adoptAll(n); });
        if (current && !current.isConnected) hide();
      }
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['title', 'list'] });

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const el = tipTarget(e.target);
    if (el) arm(el); else if (current) hide();
  });
  document.addEventListener('pointerleave', hide);
  document.addEventListener('focusin', (e) => {
    const el = tipTarget(e.target);
    if (el && el.matches(':focus-visible')) arm(el);
    const input = listTarget(e.target);
    if (input) openList(input);
  });
  document.addEventListener('focusout', (e) => {
    if (tipTarget(e.target) === current) hide();
    if (listTarget(e.target) === listInput) closeList();
  });
  document.addEventListener('pointerdown', (e) => {
    hide();
    const input = listTarget(e.target);
    if (input && input === document.activeElement) openList(input);
  }, true);
  document.addEventListener('input', (e) => {
    const input = listTarget(e.target);
    if (input && e.isTrusted) openList(input);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
    const input = listTarget(e.target);
    if (!input) return;
    const open = list && !list.hidden && listInput === input;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) openList(input);
      highlight(active + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter' && open && active >= 0) {
      e.preventDefault();
      choose(list.children[active].dataset.value);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      closeList();
    }
  });
  addEventListener('scroll', (e) => { hide(); if (e.target !== list) closeList(); }, { capture: true, passive: true });
  addEventListener('resize', () => { hide(); closeList(); });
}

if (document.body) install();
else document.addEventListener('DOMContentLoaded', install, { once: true });
