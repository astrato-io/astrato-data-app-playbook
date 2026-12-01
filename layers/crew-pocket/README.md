# Crew Pocket layer

The model behind [crew-pocket](../../examples/crew-pocket/): about 1,750 invented jobs for twelve workers in four
fictional crews (build, cleaning, driving, repairs) across eight sites, from 17 August to 23
October 2026, with "today" fixed at Wednesday 14 October 2026.

| View | Table | Grain |
| --- | --- | --- |
| Jobs | `JOBS_FLAT` | one row per job: worker, crew, site, date and start time, priority, the material and supplier with its delivery date and slack, the permit, the access contact, the weather note, and 0/1 flag columns for each check (`MATERIALS_OK`, `PERMIT_OK`, `ACCESS_OK`, `WEATHER_OK`), for a one- and two-day delivery slip (`SLIP1_OK`, `SLIP2_OK`), and for done and on time |

31 fields, 0 dimensions, 15 measures and 0 stored business questions. See [questions.md](questions.md).

## Modelling choices

- **Job Ready is defined once.** `Jobs Ready` is `SUM(Materials Ok × Permit Ok × Access Ok × Weather Ok)`:
  a job counts only when all four checks pass. The app reads it per job (one row per Job ID) to
  draw the READY / BLOCKED badge, and summed for the charts, so the phone and the office board
  can never disagree about what "ready" means.
- **The what-if is in the layer.** `Jobs Ready If Delivery Slips 1 Day` and `… 2 Days` swap the
  materials flag for a precomputed `SLIP1_OK` / `SLIP2_OK` column (is the delivery still in time
  if it lands that much later?). The office what-if shows these governed counts beside its own
  per-supplier calculation.
- **Held up by each check** counts jobs failing that one check (`Job Count` where the flag is 0), so
  a job blocked twice appears in two bars.
- **Dates are text.** `Job Date`, `Week Start` and `Day Label` are ISO strings or labels, filtered
  with `inList`; there are no date dimensions or period axes.
- **No dimensions.** The layer exposes raw fields only; the app resolves dimensions by field name.

## Recreate it

No data ships with it. Load a table shaped like [schema/ddl.sql](schema/ddl.sql), recreate the
view and measures from [layer.json](layer.json), and publish. Profile your copy over MCP
([playbook step 1](../../playbook/1-read-the-layer.md)) before building on it.

[layer.ossie.yaml](layer.ossie.yaml) carries the same view and measures as Apache Ossie YAML; its
measure SQL was written from the layer's definitions, and the Astrato `custom_extensions` block the
other layers carry is left out.
