# Business questions — Companies by Town (Companies House)

7 stored questions. Full definitions are under `businessQuestions` in [layer.json](layer.json).
Build every chart from one of these (or add one) rather than composing ad-hoc queries in the app.

## How are companies spread across age bands?

Companies by bucketed age band, youngest band first.

- **Measures:** Companies
- **By:** Age Band

## How did incorporations change over the last 12 months?

Not YoY: incorporations in the 12 months to Sep 2026 and the change against the 12 months before, by town.

- **Measures:** Incorporations (Last 12 Months), Incorporations 12M vs Prior 12M %
- **By:** Town

## How old are companies in each town?

Companies, median and average age, established share and the 2025 vs 2024 incorporation YoY, by town. Survivors only.

- **Measures:** Companies, Median Age (Years), Avg Age (Years), Established Share, Incorporations YoY %
- **By:** Town

## What are the conditional company measures?

Active 5+ years, established share, incorporated in the last 12 months (age < 1), new share, aged 20+ share and young-company distress rate, by town.

- **Measures:** Active 5+ Years, Established Share, Incorporated Last 12 Months, New Company Share, Aged 20+ Share, Young Company Distress Rate
- **By:** Town

## What is the age distribution in 5-year buckets?

Companies by equal-width 5-year age bucket (40+ in the last).

- **Measures:** Companies
- **By:** Age Bucket (5-year)

## What is the status mix?

Companies by status group.

- **Measures:** Companies
- **By:** Status Group

## Which sectors are growing incorporations year on year?

Companies and incorporations in 2025 vs 2024 with YoY %, by sector.

- **Measures:** Companies, Incorporations (Latest Year), Incorporations (Previous Year), Incorporations YoY %
- **By:** Sector
