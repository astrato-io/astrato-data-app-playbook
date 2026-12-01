# Dispatch Board

One working day of dummy field-service data for a fictional operator: 12 drivers and 80 jobs across
Greater Manchester, with every allowed re-plan of every driver's day precomputed. Used by
[dispatch-board](../../examples/dispatch-board/).

| View | Table | Grain |
| --- | --- | --- |
| Routes | `ROUTES_FLAT` | one row per driver route version in a scenario |
| Stops | `STOPS_FLAT` | one row per stop of a route version, plus landmark towns and the depot |
| Grid | `GRID_FLAT` | one row per job × candidate driver in a scenario |
| History | `HISTORY_FLAT` | one row per day, the 14 days before the board day |
| Driver History | `DRIVER_HISTORY_FLAT` | one row per driver per day, the same 14 days |

No joins, no dimensions (the app groups by raw view fields) and 48 measures. No stored business
questions; [questions.md](questions.md) lists the ones an app on this layer should store.

## Modelling choices

- **Route versions, not routes.** A row in `Routes` is a driver's whole day under one hypothesis:
  the baseline, or the day after handing over up to three jobs (`Rem Job`), taking on one (`Add Job`),
  or swapping one for one. Its key is `scenario|driver|removed jobs|added job`. Every total on the row
  (jobs, on-time, late, at-risk jobs, drive, finish and overtime minutes, overtime cost) is additive
  across drivers, so **any plan is exactly the sum over its twelve route keys**. The app filters
  `Route Key` to those twelve and reads the `Plan …` measures.
- **Scenarios are baselines.** `Scenario ID` names one of 26: +15% jobs or not, times nobody or any
  one of the 12 drivers off sick. Each has its own route versions and grid.
- **The grid answers "who could take this job?"** `Grid` holds, for each job and each other driver, the
  whole-day plan if only that one job moves from the scenario baseline: ETA before and after, lateness,
  plan totals and the change on the baseline. `Rank In Job` orders the candidates; `Is Best` marks the first.
- **Yesterday on the row.** `Yday …` columns on `Routes` carry yesterday's figures, so the `… vs
  Yesterday` measures are a difference on the same row (averaged, so they survive aggregation).
- **Map geometry in measures.** `Map Lat`, `Map Lon`, `Prev Lat`, `Prev Lon` and `Stop Sequence` let a
  chart or the app draw stops and route legs per stop; `Map Status` codes 0 on time, 1 at risk, 2 late,
  3 town, 4 depot.

## Gotchas

- `Day` on the history views is a string; sort by it or by `Day Label`'s order, not as a date.
- The `Cand …` measures are relative to the scenario baseline. With other moves already staged they no
  longer apply: query the `Plan …` measures for the exact twelve keys instead.
- Landmark towns and the depot are rows in `Stops` with route key `LANDMARK`; include it in any `Route
  Key` filter that should still show them on a map.
- Measure definitions here come from the script that created them (sum, average, max or count of one
  column, or a ratio or difference of two); the export could not read the full snapshot. See
  `layer.json`'s `$comment`.

## Files

- [layer.json](layer.json): views, fields, measures with their definitions and formats
- [layer.ossie.yaml](layer.ossie.yaml): the same model as Apache Ossie YAML
- [questions.md](questions.md): the questions an app on this layer should store
- [schema/ddl.sql](schema/ddl.sql): the five tables, empty
