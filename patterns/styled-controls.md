# Styled controls

No browser-default dropdowns or tooltips. A grey OS dropdown or a native `title`
tooltip on a bespoke page reads as unfinished, and each browser draws them differently. Every
`<select>`, its open list, every suggestion list and every tooltip uses the app's own style.

## When

Every app, from the first pass. It costs two imports.

## How

1. Copy [kit/ui/controls.css](../kit/ui/controls.css) and [kit/ui/controls.js](../kit/ui/controls.js)
   into `src/ui/` unchanged, and import them in `main` after the app's own styles
   ([kit README](../kit/README.md#ui--no-browser-default-dropdowns-or-tooltips)).
2. Keep writing plain HTML: `<select>`, `title="…"`, `el.title = …`, `<input list>`. The script
   moves every `title` (including ones set later, or by a library) to `data-tip` and shows it as
   a styled tooltip on hover and keyboard focus; it replaces the datalist popup with a styled list.
3. Theme it with `--ui-surface`, `--ui-ink`, `--ui-line`, `--ui-accent`, `--ui-tip-bg`,
   `--ui-tip-ink` and `--ui-radius`, on `:root` and on the dark-mode class if the app has one.
   The app's own `select` rules (border, padding, colours) still win: the kit's look sits in a
   cascade layer.
4. Run the smoke test. It fails on any `title` attribute left on an HTML element, any `<select>`
   the OS still draws and any `<input list>`, and lists them in `nativeControls` in the report.

## Gotchas

- **The open list of a `<select>` is styled only where `appearance: base-select` is supported**
  (Chromium 135 and later, so the Astrato desktop and Chrome viewers). Elsewhere the closed control
  is styled and the open list stays the browser's. When an exact look everywhere matters, build a
  button with a listbox instead of a `<select>`.
- **Date and time pickers cannot be styled.** The field can; the calendar that opens cannot. Where
  the calendar matters, use a styled period control (preset buttons, a month list) instead.
- **A `<title>` inside an inline SVG is a native tooltip too**, and the check does not catch it:
  write the text as `title` on the SVG's HTML parent instead.
- A tooltip is a hint, never the only place a fact lives: the script keeps the text available
  to screen readers, but touch screens never hover. Put anything a reader needs on the page.
- An element with no text of its own (an icon button) gets the tooltip text as its `aria-label`;
  give it a real `aria-label` when the tooltip is longer than a name.

## Examples

Every example imports the shared `kit/ui/controls.css` and `kit/ui/controls.js` from its `main`
(`../../../../kit/ui/…`), so a fix in the kit reaches all of them. Ones that lean on them most:

- tideline: four filters as selects and a river search with suggestions: [app.ts:73](../examples/tideline/project/src/app.ts#L73)
- uk-air-quality: heat-map cells with a tooltip per month: [app.ts:423](../examples/uk-air-quality/project/src/app.ts#L423)
- support-service-desk: icon buttons whose tooltip changes with state: [app.ts:181](../examples/support-service-desk/project/src/app.ts#L181)
