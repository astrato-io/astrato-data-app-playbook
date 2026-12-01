# DIY retail pricing layer (synthetic)

The model behind [price-slider](../../examples/price-slider/): 30 invented products of a fictional
DIY and garden retailer, 52 weeks of sales, and the outcome of 41 candidate prices per product over
the next 8 weeks.

| View | Table | Grain |
| --- | --- | --- |
| Products | `PRODUCTS_FLAT` | one row per product: category, today's price and unit cost, fitted elasticity and curvature, the profit-maximising price (`OPT_*`), the 8-week upside, stock on hand and the next delivery, last 4 weeks and the 4 before (`L4W_*`, `P4W_*`), and a pricing stance label (such as "Under-priced") |
| Sales | `SALES_WEEKLY_FLAT` | one row per product per week of history: units, revenue, profit, average price, margin, promotion flag and season index, with the product's facts repeated (`P_*`) so the history view can answer range questions alone |
| Grid | `PRICE_GRID_FLAT` | one row per product per price point (`PRICE_IDX` 0–40, ±30% around today): weekly units, demand, revenue and profit, 8-week totals, margin, stock-out day, and each one's change on today's price; `IS_CURRENT` and `IS_BEST` mark today and the best price |
| Forecast | `FORECAST_WEEKLY_FLAT` | one row per product × price point × week of the next 8: units, demand, revenue, profit and stock at the end of the week |

93 fields, 3 dimensions (Sales Week, Forecast Week, Price Point), 54 measures with descriptions,
0 stored business questions. See [questions.md](questions.md).

## Modelling choices

- **The what-if is materialised.** Elasticity is estimated by regression on the 52-week history
  (controlling for season and promotion); the generator then writes the outcome of every price point
  into `Grid` and `Forecast`, capped by stock on hand plus the inbound delivery. The app never
  computes demand: a slider move picks a row.
- **Best price is stored**, not searched in the app: the price point with the highest 8-week gross
  profit after the stock limit (`Best Price`, `Upside 8 Weeks`, `Upside Pct`).
- **Stock-out day 57 means none.** `Stockout Day` runs 1–56 over the 8 weeks; 57 is "no stock-out",
  and the app shows it as "None in 8 wks".
- **Period-on-period is stored**: `Revenue PoP`, `Profit PoP` and `Units PoP` compare the last 4
  weeks with the 4 before, as ratios.
- **No joins.** Product facts are repeated on the history view rather than joined.

## Recreate it

No data ships with it. Load tables shaped like [schema/ddl.sql](schema/ddl.sql), recreate the views
and measures from [layer.json](layer.json), and publish. Profile your copy over MCP
([playbook step 1](../../playbook/1-read-the-layer.md)) before building on it.

[layer.ossie.yaml](layer.ossie.yaml) carries the same model as Apache Ossie YAML.
