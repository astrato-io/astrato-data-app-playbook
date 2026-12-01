# Stock Warehouse Team Dashboard — Pick Rush

A fictional distribution centre wants its pickers coached, not ranked. *Picker:* how am I doing
against my own best, what will tomorrow throw at me, and what have I earned? *Supervisor:* how is
the team pacing, which aisles are causing trouble, who wants to swap shifts, and do we have the
cover for a volume spike tomorrow? Both views read the same pick rate, accuracy and fair pace from
one semantic layer, so the numbers on the floor and in the office cannot disagree. The app is
called Pick Rush on screen. Every person, zone and figure in the data is invented: 30 pickers on
three shifts across six zones, 12 weeks of picks to 16 Oct 2026, and a forecast for the next day.
It is a hand-written Astrato App on Vite, TypeScript and the public `@astrato-io` packages
(visualizations 0.8, app-runtime 0.8).

![Today tab](screenshots/today.png)

## Tabs

The header has a **Picker / Supervisor** switch, the tabs for that role, "How was this built?" (the
prompt that could have built the app) and **Export to Excel**, which downloads the current tab's
table.

Picker (opens as one picker; a "Viewing as" demo switch picks another):

- **Today** — the coach headline (how far from your personal best, and where in the shift your pace eases), four KPI cards (pick rate, accuracy, fair pace, best day this week) with a week-on-week change and a native mini chart, your pick rate against your personal best over four weeks, pick rate by hour of shift, errors by type and zone, and a pace planner.
- **Tomorrow** — how many aisles will be tough tomorrow, the tough aisles ranked by difficulty (walking time, congestion, short picks, promotions), why each one is tough and when to watch it, and your shortest route: cumulative walking distance on the usual order against the suggested sweep.
- **My wins** — six private badges that are fair across zones (within 5% of your best, five 99%-accurate shifts, three rising weeks, Chilled and Frozen at standard, a level hourly pace, ten big days), each with progress, plus fair pace by zone and your weeks.

Supervisor:

- **Floor** — shift chips, team pace, accuracy and fair pace against last week, KPI cards for blocked minutes and short picks against last week, the aisle watchlist (flag an aisle as blocked) and the shift-swap queue (approve or decline).
- **Plan** — a volume control (baseline, +10%, +20%, +30%) for tomorrow: pickers short, lines at risk of missing the cut-off, coverage by shift and zone, tough aisles at that volume, and recommended actions to approve or decline.

![Plan tab](screenshots/plan.png)

## Worth copying

**One definition, two audiences.** `Pick Rate` (order lines per active picking hour), `Accuracy`
(lines picked without an error) and `Pace Vs Standard` (standard minutes earned over minutes taken,
so a Frozen picker is not penalised against an Ambient one) are layer measures
([layer.json](../../layers/warehouse-picking/layer.json)). The picker's tabs filter them to one
person; the supervisor's tabs do not. Neither page computes its own rate.

**Coaching, not ranking.** Every picker query carries a `Picker` filter ([me.ts:8](project/src/me.ts#L8)).
The coach headline compares the picker with their own personal best and names the hour their pace
eases ([me.ts:26](project/src/me.ts#L26)); nobody else appears on the page, and the copy says so.

**Badges from governed queries.** [me.ts:217](project/src/me.ts#L217) works out six badges from four
queries (daily, by zone, by hour, by week): each has a rule, a progress fraction and a line of detail,
and the cold-aisle badge is judged on fair pace, not raw speed.

**A what-if on governed rows.** The Plan tab ([floor.ts:156](project/src/floor.ts#L156)) does no
arithmetic in the browser: the `Roster` and `Forecast` views hold one row per shift, zone and volume
scenario, so the control filters `Scenario` and compares the result with `Baseline`.

Also useful:
- KPI card = number + week-on-week change + a native line or bar mini chart ([ui.ts:136](project/src/ui.ts#L136));
- field lookup by name and view, so `Zone`, `Aisle` and `Scenario`, which several views share, resolve to the right field ([layer.ts:40](project/src/layer.ts#L40)), and one `getData` helper that returns plain rows keyed by name;
- a slow WebGL background that pauses under `prefers-reduced-motion` ([shader.ts](project/src/shader.ts));
- a per-tab Excel download from a dependency-free `.xlsx` writer ([xlsx.ts](project/src/xlsx.ts)).

## Semantic layer

[`layers/warehouse-picking`](../../layers/warehouse-picking/) ("Warehouse picking (illustrative
synthetic data)") has 5 views, no joins, no stored dimensions and 34 measures.

- **Views:** `Picks` (picker × working day × hour of shift), `Aisles` (aisle × day), `Forecast` (tomorrow, aisle × volume scenario), `Roster` (tomorrow, shift × zone × volume scenario) and `Routes` (each leg of the usual and the suggested walk per zone). Each view is queried on its own.
- **Measures:** from `Picks`, `Lines Picked`, `Units Picked`, `Picking Hours`, `Pick Rate`, `Accuracy`, `Pace Vs Standard`, `Travel Share`, `Personal Best Rate` and the three error types; from `Aisles`, difficulty, congestion, seconds per line, blocked minutes and short picks; from `Forecast`, forecast lines, difficulty and `Tough Aisles`; from `Roster`, predicted lines, capacity, pickers rostered, needed and short, `Lines At Risk` and `Coverage Pct`; from `Routes`, metres and minutes, per leg and cumulative.
- **Business questions:** none.

## Rebuild from nothing

1. **Data.** Load five tables shaped like [schema/ddl.sql](../../layers/warehouse-picking/schema/ddl.sql). No data or generator is shipped. `Work Date` and `Week` are ISO date text; `Hour Of Shift` and `Leg No` are text that sorts in order; `Scenario` takes `Baseline`, `+10% volume`, `+20% volume` and `+30% volume`; `Route` takes the usual and the suggested walk.
2. **Layer.** Recreate it from `layers/warehouse-picking/layer.json`, replacing `YOUR_DATABASE` and `YOUR_SCHEMA`, then publish it.
3. **App.** Change `TODAY` and `TOMORROW` in [ui.ts](project/src/ui.ts#L7), the watchlist week in [floor.ts](project/src/floor.ts#L69) and the default picker in [app.ts](project/src/app.ts#L39) to match your data, then see Run it.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/visualizations, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

## Caveats

- **The workflows are mocked.** Shift-swap approvals, blocked-aisle flags and staffing actions live in module memory for the session ([floor.ts:23](project/src/floor.ts#L23)); nothing is written back, and the screen says so.
- **"Viewing as" is a demo switch.** In a real build a picker sees only themselves, enforced by row-level security on the layer, not by the app.
- **Fixed dates.** `TODAY`, `TOMORROW` and the watchlist week are constants that match the sample data.
- No stored business questions, joins or dimensions: every object and query reads measures over one flat view.
- Most of the page (coach headlines, badges, watchlist, swap queue, cover grid, planner) is HTML over app queries; the charts and KPI mini charts are native objects.
- **Ported for this repo.** The app was built on the private `@astrato` packages (visualizations 0.6); here it imports the public `@astrato-io` packages (visualizations 0.8, app-runtime 0.8). Only the package names changed, and `npm run build` (tsc and vite build) passes, but it has not been run against a layer since the port.
- `layer.json` and `layer.ossie.yaml` were written from a field-by-field read of the published layer over MCP and the measure definitions the layer was authored from, not from the server's own export. Measure formats are not included.
- No smoke test or compile check is shipped.
