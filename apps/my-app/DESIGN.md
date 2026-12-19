# GO – Direction: design

**Form:** a monthly briefing checked for the same handful of numbers every month: a headline
and a row of KPI cards above a grid of charts, then two tabs that answer the next questions
(who, and is it the service). Chosen because the reader comes once a month to the sales review
and needs the same five figures plus "where did it move". Archetype: command-centre, one screen
per tab at 1440×860.

## Who reads it

The commercial director of the trading company, at the monthly sales review with the account
managers. The decision: **which accounts and categories to chase, and whether shipping is
costing sales**, now that year-on-year growth has stalled.

## The finding it leads with (verified 2026-11-24 over MCP)

- June 2023 gross sales **$37,637**, **−1.7%** on June 2022 ($38,298), after January–April 2023
  ran **+100% to +190%** year on year (March $123,473 vs $42,586).
- Orders fell to **39** (76 in March); sales per order **$965**, −21.9% on June 2022.
- Shipping got worse at the same time: **56.4%** of June orders shipped early or on time,
  against **83.9%** in June 2022 (17 of 39 late).
- Next step in the headline: review the customers with the largest fall on the same month last
  year (drivers table) and United Package's late shipments.

Every figure on screen is a live query, so the headline follows the selections.

## Look (Groupe Ouellet charte graphique, relevé 2026-12-18)

- Black header band (`--go-black`) with a typeset GO wordmark (green dot in the O, then GROUPE / OUELLET),
  menu tabs in white 12px bold capitals; white cards on a `--go-bg-100` page, `--go-border-light` hairlines.
- One accent: `--go-green #3CB44B` (this-year series, active tab, the Excel action button, good news).
  Red `#EA0029` is the brand's price colour only, so this app never uses it: bad news is **black with ▼**.
- Chart series: green, black, `#757575`, `#BBBBBB`; delivery status Early green, On Time `#BBBBBB`,
  Late black, Not Shipped `#DEDEDE`.
- Open Sans only (400/600/700 from @fontsource; the charte also lists 200 and 900, unused), charts included.
- Corners 5px on buttons, 3–4px elsewhere; no shadows. Titles 22.5px regular, card titles bold black,
  subtitles `#696969`.

## Layout in words

**Overview: "Is sales growth holding up?"** Headline sentence with the next step. KPI row:
Gross sales, Orders, Active customers, Sales per order, On-time delivery, each "This Month" with
its stored YoY comparison and a native mini line by Order Month. Below: "Gross sales by month
against the same month a year earlier" (Trailing 12 Months; lines), "Year-on-year growth by
month" (bars of Gross Sales YoY % (12m)), and "Which customers moved sales on the same month
last year?" (drivers table: change, now, a year earlier, sparkline).

**Customers: "Where are sales concentrated, and who slowed?"** Category bar (Gross Sales,
share in the label), top-10 countries, customers table with rank, share, orders and a monthly
sparkline, and category YoY growth in the Review Month.

**Delivery: "Are orders shipping on time?"** On-time KPI card, on-time rate by shipper, delivery
status by month (stacked bars of Order Count), and a shipper table (orders, on-time %, average
days to ship, late or unshipped orders, average freight).

Filters on every tab: Category, Country, Shipper, Salesperson. Sticky selection bar with chips
and Clear all. Excel report in the header.

## What the design avoids

- No margin analysis: COGs is a flat 30% of sales in this data, so margin never moves.
- No "Revenue" (the stored measure subtracts a flat 30% and discounts; it is gross profit, misnamed).
- No month selection: Order Month is on the Orders view that holds the time axis, and a
  selection there breaks every period comparison. Month bars and lines select nothing, and say so.
- No stock panel: the Reorder view is not joined, so it would ignore every filter.
- No dark mode, no default chart colours, no HTML tables or hand-drawn charts.
