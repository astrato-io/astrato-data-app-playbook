# Support Service Desk — a bug desk with writeback through Business Workflows

A support lead and the engineers who triage bugs ask, every morning: *how many bugs are open, did we
close more than we raised this week, how long is each priority taking, and what needs picking up?*
The app answers that on one board and lets them act on a bug without leaving it. In the screenshots
there are 3,939 bugs: 196 in progress and 515 in the backlog; 35 raised in the latest week (+6% on
the week before) and 3 completed; finished bugs took 692 days to reach Done on average for Critical
and 710 for Low.

It is a code-built rebuild of a classic Astrato workbook, on Vite, TypeScript and the public
`@astrato-io` packages (visualizations 0.8, app-runtime 0.8). Its main lesson is the write path:
every change is a **Business Workflow** stored in the semantic layer, which the app runs by name.
The live app's heading still reads *Bug Reporter*.

<p>
  <img src="screenshots/board.png" width="240" alt="Board: total bugs with a monthly sparkline, raised and completed this week against the week before, days to Done by priority, the bug table with status, priority and assignee, top reporters and who is active (names blurred)">
  <img src="screenshots/bug-panel.png" width="240" alt="Bug panel: a Done bug's editable title and description, status, priority as four buttons, story points, assignee and reporter, and its comments (names blurred)">
  <img src="screenshots/backlog-dark.png" width="240" alt="Board in dark mode with the table scoped to Backlog, 515 of 3,939 bugs, critical security bugs at the top (names blurred)">
</p>

## Screens

Above the board: **Acting as**, **New bug**, a light/dark toggle and Astrato's own filter bar with
four fields (priority, status, assignee, reporter), *New filter* and removable chips. A filter
applies at once to every number, the table and the side cards.

- **Board** — *Total bugs* in the current filter with a sparkline of bugs raised per month over two years; *Raised this week* and *Completed this week*, each the 7 days to the latest date in the data against the 7 before, with 12 weekly bars; *Days to Done*, the average days open of finished bugs by priority; *Show bugs*, a table scoped to All / In progress / Backlog / Done with counts, search by id or title, sortable columns and paging; *Top reporters* (all time or 30 days) and *Who is active* (comments in 7, 30 or 90 days).
- **Bug panel** — opened from a row, it slides over the board: editable title and description, status with *Resolve bug*, priority as four icon buttons, story points, assignee with *Assign to me*, reporter, who raised and last updated it, then its comments (add one) and its history (*updated the Priority 3 ⇒ 2*). Resolving plays a short confetti burst. `#bug-<id>` opens a bug directly.
- **New bug** and **Add a person** are dialogs; both write through workflows.

## Worth copying

**Writes as named Business Workflows.** The layer holds five virtual procedures (`Update bug
property`, `Set bug status`, `Add bug comment`, `Create bug`, `Add person`); the app sends a name and
named arguments with `app.runDataAction` and never SQL, a table or who is acting
([workflows.ts:28](project/src/workflows.ts#L28)). Each workflow validates its arguments and refuses
with a reason (`ASTRATO_WF_ERROR: …`), which rolls the transaction back and reaches the user as the
toast text; the acting user is bound in the layer from the signed-in viewer. If the runtime reports
an *unknown* outcome, the write may have committed, so the app says so and asks for a refresh
instead of retrying ([workflows.ts:34](project/src/workflows.ts#L34)). The definitions are in
[layer.json](../../layers/support-desk/layer.json) under `dataActions`.

**One write interface that degrades to read-only.** [store.ts](project/src/store.ts) is every write
the page can make. It checks that `runDataAction` exists and treats 401/403/404 as "saving is off"
([store.ts:71](project/src/store.ts#L71)); the page then shows a *Read-only* chip that explains what
saving needs, and disables *New bug*, rather than failing on the first edit. A public link lands in
this state.

**Save, then re-read.** A panel control changes only once the warehouse confirms; the panel then
re-reads the bug, its history and its comments, so what it shows is what was stored, and a failed
save puts the control back ([panel.ts:443](project/src/panel.ts#L443)).

**History as the source of truth.** No workflow updates a bug row: each change is a new row in a
change log, and the layer's `Bugs` view reads the newest row per property. The audit trail in the
panel is free, and every write is an insert. See the [layer README](../../layers/support-desk/README.md).

Also useful:
- Astrato's filter bar (`astrato-app-filter-bar`) limited to four fields, in auto mode with associative filtering off, with the app listening to the selection group and re-querying every card ([filters.ts:81](project/src/filters.ts#L81));
- a "this week" window anchored on the latest date in the data, not today, so a dataset that stops moving still compares a real week with the week before ([app.ts:100](project/src/app.ts#L100));
- every layer name in [config.ts](project/src/config.ts), checked at boot against the field metadata; a miss fails with the list of what the layer has ([fields.ts:88](project/src/fields.ts#L88));
- a deep link per bug that survives a reload ([app.ts:150](project/src/app.ts#L150));
- a boot failure that shows the runtime's message and request id with a Reload button ([main.ts](project/src/main.ts));
- motion (count-up, drawn sparkline, growing bars, confetti) all skipped under `prefers-reduced-motion` ([motion.ts](project/src/motion.ts)).

## Semantic layer

[`layers/support-desk`](../../layers/support-desk/) ("Support Desk"): 13 views, 9 joins, no stored
dimensions, 9 measures, no stored business questions and 5 Business Workflows.

- **Views:** `Bugs` (one row per bug as it is now), `Bugs History` (one row per change), `Comments`, the change log the workflows write to, `Priority` and `Status` lookups, and the people table joined once per role (Assignee, Reporters, Created By, Updated By, Changed By, CommentMadeBy).
- **Measures used:** `No of bugs`, `Bugs in Backlog`, `Bugs in Progress`, `Raised bugs (L7D)` / `(PW)`, `Resolved bugs (L7D)` / `(PW)`, `No of comments`, `Bugs raised L30D`. Days to Done is `AVG(No Of Days Open)` built in the query.

## Rebuild from nothing

1. **Data.** Create tables shaped like [`schema/ddl.sql`](../../layers/support-desk/schema/ddl.sql), and write the `BUGS` and `BUGS_HISTORY` views over the change log yourself (their SQL is not included). No data is shipped.
2. **Layer.** Recreate it from [`layer.json`](../../layers/support-desk/layer.json), pointing the views and the workflow SQL at your schema, set writeback mode to `dataActions`, and publish it.
3. **App.** See Run it.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/sdk, @astrato-io/visualizations, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints; signed in, the workflows can write
astrato build .
```

## Caveats

- **Not to the playbook's standard for charts.** Only the filter bar is a native Astrato object. The KPI cards, sparklines, Days to Done bars, side cards and the table are drawn by the app from direct governed queries ([data.ts](project/src/data.ts)), not stored business questions; the layer has none.
- Days to Done is `AVG` of the `No Of Days Open` column built in the query ([data.ts:286](project/src/data.ts#L286)), not a stored measure. The week cards count from the bug rows loaded in the page ([app.ts:100](project/src/app.ts#L100)), because the layer's L7D/PW measures count against today.
- **Writes need a signed-in viewer.** A public publication cannot run Business Workflows, so the public demo is read-only. The *Acting as* picker is kept from the original workbook but no longer decides who writes: the workflows record the signed-in viewer, and a first visit picks a random person ([app.ts:371](project/src/app.ts#L371)).
- New bug ids are one more than the highest in the change log (no sequence is reachable from a virtual procedure), so two bugs created at the same moment could collide.
- The `BUGS` and `BUGS_HISTORY` view SQL is not part of the layer and not included.
- Bug titles and descriptions are synthetic. The original people table holds real names, so every name and avatar in the screenshots is blurred.
- The screenshots come from this source run with `astrato dev` against the original layer, signed in, so *New bug* is enabled; the public demo shows *Read-only* instead.
- No smoke-test run is recorded for this export; `vite build` passes.
- `astrato.json` carries a zero placeholder `semanticLayerId`; `layer.json`'s datasource is a placeholder too.
