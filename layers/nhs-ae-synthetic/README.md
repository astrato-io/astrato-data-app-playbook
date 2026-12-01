# NHS A&E Performance layer (synthetic)

The layer behind [nhs-ae-performance](../../examples/nhs-ae-performance/): monthly A&E
attendances and waits for 38 **synthetic** trusts, January 2023 to September 2026, shaped like
NHS England's monthly A&E Attendances and Emergency Admissions statistics. 2 views, 1 join,
10 dimensions, 10 measures and 3 stored business questions.

**The figures are not NHS England's.** They were generated for the demo: trust names are made
from a town and a generic suffix, sizes and quality are random, and the four-hour rate follows a
simple model (Type 1 worse in winter, slowly improving). Do not read any trust's numbers as a real
hospital's performance. For real figures, load NHS England's published monthly A&E data into the
same two tables.

| View | Source | Grain |
| --- | --- | --- |
| `Attendances` | `AE_ATTENDANCES` | one row per trust, month and department type: attendances, within and over 4 hours, over 12 hours from arrival, emergency admissions, over 12 hours from decision to admit, ambulance arrivals |
| `Trusts` | `TRUSTS` | one row per trust: name, region, town, size band, teaching status |

`Attendances.Trust ID` → `Trusts.Trust ID`, many to one.

## Modelling choices and gotchas

- **Rates are ratios of sums**, never averages of monthly rates: `4-Hour Performance %` is
  SUM(Within 4 Hours) / SUM(Attendances), so it weights big trusts and busy months properly.
  `Admission Rate` and `12-Hour Wait Rate` work the same way.
- `12-Hour Trolley Waits` is the decision-to-admit measure (the `DTA_OVER_12_HOURS` column);
  `12-Hour Waits from Arrival` counts from arrival. Label which one a chart shows.
- `Attendances YoY %` is year to date against the same window last year, on `Period Axis`
  (month level, ending at the latest month in the data).
- `Region Drill` goes Region → Trust. The app builds its own drill menu on top of the dimensions
  rather than using it.
- Small trusts have no Type 2 (specialty) rows, so a department-type breakdown does not cover
  every trust equally.

## What is in this folder

`layer.json`, `layer.ossie.yaml`, `questions.md` and `schema/ddl.sql` were written on 2026-12-01
from the Astrato MCP read tools (views, fields, the join, items, every stored question, and the
exact definitions of the ratio measures and the time and drill dimensions), not from the engine's
own V3 export, which the exporting client could not read. The plain SUM measures were transcribed
from their descriptions and fields. The Ossie file is a portable projection written for this
playbook, without Astrato's extensions.

## Data source

Synthetic. Modelled on the structure of NHS England's monthly A&E Attendances and Emergency
Admissions statistics (published under the Open Government Licence v3.0), but no NHS England
figures are used or included. No data is in this repository.
