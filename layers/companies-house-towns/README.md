# Companies by Town layer (Companies House open data)

The layer behind [companies-house-mapped](../../examples/companies-house-mapped/): a sample of
companies on the Companies House register in 12 English towns. 1 view, no joins, 11 stored
dimensions, 16 measures and 7 stored business questions.

| View | Source | Grain |
| --- | --- | --- |
| `Companies` | `COMPANIES` | one row per company: name, number, status, category, incorporation date, first SIC code, registered-office postcode and town, postcode-centroid latitude and longitude, age in years, an active flag |

## Modelling choices and gotchas

- **A sample of survivors.** The extract is 5,000 sampled live companies per town from one
  register snapshot (1 Oct 2026), and holds no dissolved companies. Ages are ages of survivors;
  survival or failure rates cannot be computed, and town sizes are not proportional.
- **Sector** maps the first SIC code's 2-digit division to 16 sectors by string range; 98000,
  99999 and blanks are Unclassified. About 178 rows carry old 4-digit SIC 2003 codes, which fall
  into the matching 2007 division as strings.
- **Age Band** labels are zero-padded (`00-01`, `01-03` … `20+ yrs`) so they sort in age order
  without a custom sort. `Age Bucket (5-year)` is an engine bucket, 0–40 in eight buckets with
  40+ in the outer one.
- **Two time axes, two comparisons.** `Incorporation Year` is anchored at the snapshot, so the
  latest full year is 2025 and `Incorporations YoY %` compares 2025 with 2024 (2026 is a part
  year). `Incorporation Rolling 12 Months` gives `Incorporations 12M vs Prior 12M %`, which is not
  year-on-year and should be labelled so.
- `Young Company Distress Rate` is the share of companies under 3 years old whose status is not
  exactly Active. It is not a failure rate.
- The runtime query API refused filters on stored dimension keys while charts accepted them; the
  app filters on the raw fields behind them (`Post Town`, `Postcode` and so on).

## What is in this folder

`layer.json`, `layer.ossie.yaml`, `questions.md` and `schema/ddl.sql` were written from the
Astrato MCP read tools on 2026-12-01, not from the engine's own V3 export, which the exporting
client could not read. They hold the view, every field, dimension, measure and stored question
by name, with descriptions, formats and the questions' full definitions, but **not** the
dimension and measure formulas; each measure's description states its rule. The Ossie file
carries only the plain aggregates.

## Data source and licence

Contains public sector information licensed under the
[Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
Source: Companies House Basic Company Data (snapshot 1 Oct 2026), with postcode centroids from
postcodes.io (Contains OS data © Crown copyright and database right; Royal Mail data © Royal Mail
copyright and database right; ONS data © Crown copyright). See [DATA-SOURCES.md](../../DATA-SOURCES.md).
