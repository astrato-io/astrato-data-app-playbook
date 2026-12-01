# Crew Pocket — what is my next job, and is it ready?

A phone-first app for people who have never had data: site crews, cleaners and drivers. A crew
member taps their name and gets one answer: *what is my next job, and is it ready to start?* Ready
means four things are true: the materials are delivered, the permit is signed, access is confirmed
and the weather is fit. That rule is defined once in the semantic layer, so the badge on the phone
and the counts on the office board always agree. When a job is blocked, one tap sends the reason to
the office, which approves a re-plan or chases it, signs off finished jobs, and checks what happens
if a delivery slips a day or two.

The data is synthetic: four fictional crews (build, cleaning, driving, repairs), twelve workers
and eight sites, with "today" fixed at Wednesday 14 October 2026. The app was built from one prompt,
which it shows under its **?** button. A hand-written Astrato App on Vite and TypeScript.

<p>
  <img src="screenshots/next-job.png" width="200" alt="Next job on a phone: greeting, the next job card with a READY or BLOCKED badge, the four checks for materials, permit, access and weather, and big Done and Blocked buttons">
  <img src="screenshots/my-week.png" width="200" alt="My week on a phone: a streak of days with every job done, and KPI cards for jobs finished, done on time and ready on arrival, each with a change on last week and a mini area chart">
  <img src="screenshots/office.png" width="200" alt="Office on a phone: what needs you today, three KPI cards and the queue of blocked requests and finished jobs waiting for approval or sign-off">
  <img src="screenshots/what-if.png" width="200" alt="Office what-if on a phone: on time, a day late or 2 days late and a supplier picker, ready now 142 to ready then 117 with 25 jobs hit, the governed check, and the jobs that turn red">
  <img src="screenshots/picker.png" width="200" alt="Who is checking in: crew members' names grouped by crew, and an I am in the office link">
</p>

## Tabs

A bottom tab bar on the phone; the same single column centred on a desktop. Nothing asks the user
to filter: every screen is already about them.

- **Who is checking in?** — names grouped by crew, big tap targets, and *I am in the office*. The chosen name is remembered.
- **Next job** — a greeting, any answer from the office ("Office said yes" / "try again") and any delivery warning; the next job as a hero card with a READY or BLOCKED badge, the four checks in plain words ("Concrete blocks x300 here by Mon 12 Oct", "Facilities desk confirmed access") and **Done** / **Blocked** buttons. Done shows a toast with Undo; Blocked opens a bottom sheet of reasons, the likeliest first, with an optional note. Below: requests waiting on the office, the rest of the jobs in order, the next 8 working days as ready against blocked bars, and what is done today.
- **My week** — a streak of days with every job done and a dot per day; KPIs for jobs finished last week, done on time and ready on arrival, each with its change on the week before and a mini area chart; this week planned against done, day by day; wins; a spreadsheet of the week. Written to feel good, not like surveillance.
- **Office** — what needs you today: ready rate for the next 8 days, jobs finished and done on time, each with a mini chart; the queue of blocked requests (**Approve and re-plan** or **Decline, try it**) and finished jobs to **Sign off**; *What if a delivery slips?* (on time, a day late, 2 days late, by supplier), with the jobs that turn red, a button to warn the crew members affected, and a chart of ready jobs per day under each case; what is holding jobs up, by crew and check; every crew's ready rate with a mini chart; a spreadsheet of the job board with the scenario column.

## Worth copying

**One definition of "ready", read per row.** `Jobs Ready` is `SUM(Materials Ok × Permit Ok × Access
Ok × Weather Ok)`. The jobs query groups by Job ID and asks for that measure, so each job's badge is
the layer's answer for that one job, not a rule restated in the app ([data.ts:75](project/src/data.ts#L75)).
The same measure, summed, draws the office charts. The four flags are then turned into sentences
for the checklist ("Plasterboard x40 arrives on the day") and a short reason for the badge ([data.ts:107](project/src/data.ts#L107)).

**A what-if the layer can vouch for.** `Jobs Ready If Delivery Slips 1 Day` and `… 2 Days` replace
the materials flag with a precomputed "still in time if it lands later" flag. The office what-if
works per supplier in the app, and when it covers all suppliers it prints the governed count beside
its own, so a mismatch shows ([app.ts:678](project/src/app.ts#L678)). The chart under it draws the
three governed measures by day.

**A phone UI for people without dashboards.** One question per screen, verbs on the buttons, a
bottom sheet for the one form ([app.ts:279](project/src/app.ts#L279)), toasts with Undo, and a name
picker instead of sign-in ([app.ts:213](project/src/app.ts#L213)). The office queue
([app.ts:630](project/src/app.ts#L630)) closes the loop: the answer appears on the crew member's
Next job screen.

Also useful:
- a chart queue per screen: `mount` queues a spec, `flush` compiles each into a native object and themes it with operations, `clear` removes the screen's instances before the next render ([charts.ts:61](project/src/charts.ts#L61));
- the direct engine query that resolves names to field keys and returns plain rows ([layer.ts:64](project/src/layer.ts#L64));
- a small spreadsheet writer with no dependency, used for the week and the job board ([xlsx.ts](project/src/xlsx.ts), called at [app.ts:594](project/src/app.ts#L594));
- a WebGL background that pauses under `prefers-reduced-motion` ([shader.ts:73](project/src/shader.ts#L73)).

## Semantic layer

[`layers/crew-pocket`](../../layers/crew-pocket/) ("Crew Pocket"): 1 view, no joins, 31 fields,
0 dimensions, 15 measures, 0 stored business questions.

- **View:** `Jobs` (`JOBS_FLAT`): one row per job, with 0/1 flags for each check, for a one- and two-day delivery slip, and for done and on time.
- **Measures used:** Jobs Ready, Jobs Blocked, Jobs Planned, Jobs Done, On Time Rate, Ready Rate, Jobs Ready If Delivery Slips 1 Day and 2 Days, Held Up By Delivery / Permit / Access / Weather.
- **Defined but unused:** Hours Planned, Jobs On Time (used only inside On Time Rate and the history query), Ready Rate If Delivery Slips 1 Day.

## Run it

```sh
cd project
npm install                # public npm: @astrato/app-runtime, @astrato/sdk, @astrato/visualizations, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints, at a phone width
astrato build .
```

Load a table shaped like [`schema/ddl.sql`](../../layers/crew-pocket/schema/ddl.sql) first; the
dates the app asks for are fixed in [data.ts](project/src/data.ts#L5), so either load data around
those dates or move them.

## Caveats

- **Built from one prompt as a demo**, not to the playbook's standard: the layer has no stored business questions and no dimensions, and charts are built from measures and raw fields directly.
- **Older packages.** It runs on `@astrato/app-runtime` 0.2, `@astrato/sdk` 0.4 and `@astrato/visualizations` 0.6.0, not the `@astrato-io` packages the other examples use. Moving it means renaming the imports and re-checking the chart operations.
- **Nothing is written back.** Who you are, finished jobs, blocked requests, approvals and crew warnings live in `localStorage` (`crew-pocket-v1`, [app.ts:29](project/src/app.ts#L29)); two blocked requests are seeded so the office queue is never empty.
- **"Today" is fixed** at 14 Oct 2026 ([data.ts:5](project/src/data.ts#L5)), with the weeks hard-coded beside it, to match the synthetic data.
- KPI values and their changes on last week are worked out in the browser from the history query; the mini charts beside them are native objects on the same measures.
- The per-supplier what-if is an app calculation on the delivery slack; only the all-suppliers case is checked against the governed slip measures.
- No selections or click-to-filter: every chart is fixed to the signed-in worker or to all crews.
- The header of `charts.ts` mentions a Gantt the app does not draw.
- Worker, site and supplier names are invented by a data generator, which is not included.
- `astrato.json` carries a zero placeholder `semanticLayerId`; `layer.json`'s datasource is a placeholder too.
