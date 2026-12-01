# Warehouse picking (illustrative synthetic data)

The layer behind [stock-warehouse-dashboard](../../examples/stock-warehouse-dashboard/): five flat
tables for a distribution centre's pick team, with the pick rate, accuracy and a zone-fair pace
defined once so pickers and supervisors read the same figures.

| View | Table | Grain |
| --- | --- | --- |
| `Picks` | `PICKS_FLAT` | One row per picker, working day and hour of shift: lines, units, errors by type, pick, travel and standard minutes, the picker's personal best rate, shift, zone and team lead |
| `Aisles` | `AISLES_FLAT` | One row per aisle and working day: lines, seconds per line, congestion, blocked minutes, short picks and a 0–100 difficulty score |
| `Forecast` | `AISLE_FORECAST_FLAT` | Tomorrow, one row per aisle and volume scenario: predicted lines and seconds per line, difficulty and its band, whether the aisle is tough, why, and its peak hour |
| `Roster` | `ROSTER_FORECAST_FLAT` | Tomorrow, one row per shift, zone and volume scenario: predicted lines, rostered capacity, pickers rostered, needed and short, lines at risk |
| `Routes` | `ROUTES_FLAT` | One row per leg of the usual and the suggested walk through a zone: metres and minutes, per leg and cumulative |

- **No joins and no stored dimensions.** Each view is queried on its own; `Zone`, `Aisle` and `Scenario` appear in several views, so look fields up by view.
- **34 measures**, all simple aggregates or ratios of aggregates. The ones that matter: `Pick Rate` = SUM(Lines) / SUM(Pick Minutes) × 60; `Accuracy` = (SUM(Lines) − SUM(Errors)) / SUM(Lines) × 100; `Pace Vs Standard` = SUM(Standard Minutes) / SUM(Pick Minutes) × 100, where 100 is on standard for the zones worked; `Coverage Pct` = SUM(Capacity Lines) / SUM(Predicted Lines) × 100.
- **Scenarios are rows.** `Forecast` and `Roster` hold one row per scenario (`Baseline`, `+10% volume`, `+20% volume`, `+30% volume`); filter on `Scenario`, never sum across it.
- **Dates are text.** `Work Date` and `Week` (the Monday) are ISO date strings, so they sort correctly as text but are not date fields. There is no time axis, so no period-comparison measures.
- `Row Count` in each table is 1 per row.
- No business questions are stored.

`layer.json` and `layer.ossie.yaml` were written from a field-by-field read of the published layer
over MCP and the measure definitions the layer was authored from, not from the server's own export.
Measure formats are not included. The database and schema are placeholders (`YOUR_DATABASE`,
`YOUR_SCHEMA`) and the datasource is the zero id.

## Data

Synthetic: every person, zone and figure is invented. No data or generator is shipped;
[schema/ddl.sql](schema/ddl.sql) gives the five tables.
