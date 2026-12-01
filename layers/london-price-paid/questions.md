# Business questions — London House Prices (Price Paid)

10 stored questions. Full definitions are under `businessQuestions` in [layer.json](layer.json).
Build every chart from one of these (or add one) rather than composing ad-hoc queries in the app.

## How are sale prices distributed in £250k buckets?

Sales per £250k price bucket from £0 to £2m and over, lowest first.

- **Measures:** Sales
- **By:** Price Bucket (£250k steps)

## How common are £1m+, new-build and freehold sales by borough?

Conditional measures per borough: share of sales at £1m or more, new-build sales and freehold share, outliers excluded.

- **Measures:** Share £1m+, New-build Sales, Freehold Share
- **By:** Borough

## How did median price and sales volume change year on year?

Governed year on year, 2025 against 2024 (time axis Sale Period (latest year)), outliers excluded: sales volume and average price change. Median price is not on this question: its year-on-year change is derived in the app from per-year medians because the engine cannot compare MEDIAN across periods.

- **Measures:** Average Price, Average Price YoY %, Sales, Sales YoY %
- **By:** Sale Period (latest year)

## How did the latest quarter compare with the one before?

Not year on year: average price and sales in 2025 Q4 against 2025 Q3 (time axis Sale Period (latest quarter)). The fallback where a year-on-year comparison is not possible.

- **Measures:** Average Price, Average Price QoQ %, Sales, Sales QoQ %
- **By:** Sale Period (latest quarter)

## How do sales split across price bands?

Sales in the four labelled price bands, in band order.

- **Measures:** Sales
- **By:** Price Band

## How has the median price moved month by month?

Median price and sales for every month 2023-2025, oldest first. Trend chart.

- **Measures:** Median Price, Sales
- **By:** Sale Month

## How many sales are flagged as outliers, by borough?

Flagged outliers against all sales per borough, most outliers first.

- **Measures:** Flagged Outliers, Sales (all)
- **By:** Borough

## What are the headline London sale price figures?

Median price, sales, flagged outliers and the conditional shares (£1m+, new build, freehold) for the sales in view; outliers excluded. Headline KPI row.

- **Measures:** Median Price, Sales, Flagged Outliers, Share £1m+, New-build Sales, Freehold Share
- **By:** Sale Year

## Which are the priciest streets?

Median price and sales per street (street, borough), priciest first. Filter to 5+ sales when reading.

- **Measures:** Median Price, Sales
- **By:** Street

## Which boroughs are most expensive, and how did they change year on year?

Every borough's 2025 average price and sales with the governed year-on-year change in sales and average price against 2024, priciest first. Borough table and map.

- **Measures:** Average Price, Sales, Average Price YoY %, Sales YoY %
- **By:** Sale Period (latest year), Borough
