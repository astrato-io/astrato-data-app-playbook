# Dispatch Board — Northline Field Services

A dispatcher at a fictional field-service operator asks, at 11:30 on a working day: *which jobs
will miss their time window, and which van should take each one?* Twelve vans cover 80 jobs
across Greater Manchester. Late jobs are red on a live map and in a queue, each with its best fix.
Pick a late job and a driver (or drag the job onto a driver row) and the whole day's on-time rate,
late jobs, overtime hours and overtime cost are recalculated in the semantic layer before you
confirm. In the screenshots the day starts at 86.3% on time with 11 late jobs and £116 of overtime;
moving J077 from D12 to D01 takes it to 10 late jobs and 87.5%.

It is the example to open for **an exact what-if with no maths in the app**: every number on screen
is a governed query for one specific plan. A hand-written Astrato App on Vite and TypeScript with
the public `@astrato-io` packages (visualizations 0.6, app-runtime 0.5) and Leaflet for the map.

<p>
  <img src="screenshots/board.png" width="240" alt="Board: four KPI cards with 14-day sparklines and change on yesterday, the job and van map with routes, and the queue of 11 late jobs with the best fix for each">
  <img src="screenshots/reassign.png" width="240" alt="A late job opened in the queue: the whole-day result of moving it to each of three candidate drivers, the best marked, and the job highlighted on the map">
  <img src="screenshots/timeline-and-drivers.png" width="240" alt="Timeline by driver: each job's arrival slot coloured on time, at risk or late; the driver table with jobs, on-time rate, overtime, finish time, van load and a 14-day on-time sparkline; the empty approval trail">
</p>

## The page

One page, no tabs. Above it: the operator and day, a **+15% jobs** switch, an **Off sick** driver
picker, **Undo** and **Export Excel**.

- **KPIs** — on-time rate, late jobs, overtime hours and overtime cost for the plan on screen, each with its change on yesterday and a native 14-day sparkline. While a move is previewed they show the previewed plan.
- **Jobs and vans** — a Leaflet map on OpenStreetMap tiles: jobs as dots (red late, amber at risk, teal on time) labelled with their lateness, vans as tags at their 11:30 position, and the selected driver's route.
- **Jobs running late** — the late-job queue, worst first, each with its window, ETA, driver and best fix. Open one to see the whole-day result of moving it to each candidate driver (late jobs, on-time rate, overtime cost, the new ETA), the best marked; pick one to preview, then **Confirm reassignment**.
- **Timeline by driver** — a native heat map of each job's arrival slot by driver, coloured by status, filtered to the plan on screen.
- **Drivers** — jobs, on-time rate, overtime, finish time, van load and a native 14-day on-time sparkline per driver. Drop a late job on a highlighted row to preview the move.
- **Approval trail** — confirmed moves proposed to the duty manager, with Approve and Decline (mocked) and undo.

## Worth copying

**A plan is a set of keys; the layer does the arithmetic.** The data holds, for every driver in every
scenario, each possible version of their day: the baseline, and the day after handing over up to three
jobs, swapping one for one, or taking one on. Each version is a row in `Routes` with its own jobs, late
jobs, on-time jobs and overtime, and its stops are rows in `Stops`. Because those totals add across
drivers, any plan of reassignments is exactly twelve route keys, one per driver, and its KPIs are one
governed query filtered to those keys ([app.ts:172](project/src/app.ts#L172)). `keysFor` turns a scenario
and a list of moves into the twelve keys, or `null` when a move breaks the rule
([model.ts:29](project/src/model.ts#L29)). Nothing is estimated in the browser.

**Candidates first, then the exact plan.** For the baseline, a job × driver grid in the layer already
holds the whole-day result of moving any one job to any driver (`Grid`, the `Cand …` measures), so the
queue can show the best fix for every late job from one query ([app.ts:179](project/src/app.ts#L179)).
Once moves are staged the grid no longer applies, so each candidate's plan is queried afresh
([app.ts:200](project/src/app.ts#L200)), and a candidate that would break the rule is shown as blocked.

**Native objects that follow the plan.** The timeline heat map is mounted once in a selection group; when
the plan changes, the app selects the plan's route keys (plus the landmark rows) on `Route Key` in that
group instead of remounting ([app.ts:193](project/src/app.ts#L193)). KPI and driver sparklines are bare
native lines on the history views ([app.ts:141](project/src/app.ts#L141), [app.ts:373](project/src/app.ts#L373)).

Also useful:
- drag a job onto a driver row to preview, through the same path as click-to-pick ([app.ts:374](project/src/app.ts#L374));
- scenarios as precomputed baselines: `scenarioId` names one of 26 (+15% jobs × any driver off sick), and the same plan logic runs on each ([model.ts:12](project/src/model.ts#L12));
- an approval trail with Approve, Decline and undo, labelled as a mock ([app.ts:584](project/src/app.ts#L584));
- OpenStreetMap tiles with a per-tile referrer policy ([map.ts:56](project/src/map.ts#L56));
- a small dependency-free .xlsx writer for the export ([xlsx.ts:179](project/src/xlsx.ts#L179), used at [app.ts:645](project/src/app.ts#L645));
- engine queries by field name per view, returning plain rows ([layer.ts:63](project/src/layer.ts#L63)).

## Semantic layer

[`layers/dispatch-board`](../../layers/dispatch-board/) ("Dispatch Board"): 5 views, no joins, no
dimensions, 48 measures, no stored business questions.

- **Views:** `Routes` (one row per driver route version), `Stops` (the stops of each version, plus landmark towns and the depot), `Grid` (job × candidate driver, the impact of moving that one job), `History` and `Driver History` (14 days, for the sparklines).
- **Measures used:** the `Plan …` totals (jobs, on-time jobs and %, late jobs, at-risk jobs, overtime hours and cost) and their `… vs Yesterday` changes; `Driver Load %`; the map and route measures (`Map Lat`, `Map Lon`, `Map Status`, `Van Lat`, `Van Lon`, `Prev Lat`, `Prev Lon`, `Stop Sequence`); the stop measures; the `Cand …` measures on the grid; the history measures.
- Every measure is a plain aggregate of one column, or a ratio or difference of two, so the layer is a good small model of "precompute the options, aggregate the choice".

## Rebuild from nothing

1. **Data.** Create the five tables in [`schema/ddl.sql`](../../layers/dispatch-board/schema/ddl.sql). The generator is **not included**. The model needs, per scenario and driver, every allowed route version with additive day totals, and its stops; plus the job × driver grid for the baseline. Build those from your own jobs, drivers and travel times.
2. **Layer.** Recreate it from [`layer.json`](../../layers/dispatch-board/layer.json), pointing the views at your tables, and publish it.
3. **App.** See Run it.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/sdk, @astrato-io/visualizations, leaflet, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

## Caveats

- **Dummy data.** One working day (Fri 16 Oct) for a fictional operator; 12 drivers and 80 jobs, invented names. The generator is not included.
- **No stored questions, no dimensions.** Every chart and query is built in the app from measures and raw view fields; it falls short of the playbook's "every object on a stored question" rule.
- **Mostly HTML.** KPI values, the late-job queue and the driver table are drawn from governed queries; only the sparklines and the timeline are native objects, and the map is Leaflet.
- **Bounded what-if.** Exact only within the route-version rule (hand over up to three, swap one for one, or take one on); other plans are refused on screen.
- **No writeback.** The approval trail and undo live in the page; "Written back (mock)" says so.
- **Package scope.** Ported from an earlier package scope to the public `@astrato-io` packages; type-checks, builds and renders the board against the original layer. Not run through the kit smoke test.
- Map tiles load from the OpenStreetMap tile service and the font from a public font CDN at run time.
- `astrato.json` carries a zero placeholder `semanticLayerId`; `layer.json`'s datasource is a placeholder too.
