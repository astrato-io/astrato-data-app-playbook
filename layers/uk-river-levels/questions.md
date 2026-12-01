# Business questions — UK River Levels and Flood Warnings

8 stored questions. Full definitions are under `businessQuestions` in [layer.json](layer.json).
Build every chart from one of these (or add one) rather than composing ad-hoc queries in the app.

## How are river levels moving today?

Headline figures for the stations and day in view: stations reporting, median day-over-day change, rising and falling counts and shares, stations above typical high and below typical low.

- **Measures:** Stations Reporting, Median Day over Day Change, Median Day over Day Change Pct, Stations With Day Pair, Stations Rising Over 10 cm, Stations Falling Over 10 cm, Share Rising, Share Falling, Stations Above Typical High, Stations Below Typical Low

## How did the average level change day over day?

Governed comparison on the Reading Day Axis: average daily mean level on the latest day, the change and % change vs the previous day, and the change in stations reporting.

- **Measures:** Mean Level vs Previous Day, Mean Level vs Previous Day %, Stations Reporting vs Previous Day

## How many stations are in each level band?

Stations by Level Band (daily mean vs typical range), in band order.

- **Measures:** Stations Reporting
- **By:** Level Band Order, Level Band

## How many stations rose or fell day over day?

Stations by Day over Day Trend bucket, in trend order.

- **Measures:** Stations Reporting
- **By:** Day over Day Trend Order, Day over Day Trend

## What was the average level each day?

Average station daily mean level and stations reporting for each UTC day, oldest first.

- **Measures:** Avg Daily Mean Level, Stations Reporting
- **By:** Reading Day

## Which flood warnings are listed?

Flood warnings and alerts by severity, with how many are still in force.

- **Measures:** Warnings Listed, Warnings in Force
- **By:** Warning Severity

## Which rivers are rising?

Median station day-over-day change per river, highest first.

- **Measures:** Median Day over Day Change, Stations With Day Pair
- **By:** River

## Which stations moved most day over day?

Station day-over-day change in daily mean level, largest rise first.

- **Measures:** Avg Day over Day Change, Median Day over Day Change Pct
- **By:** Station, Station ID, River
