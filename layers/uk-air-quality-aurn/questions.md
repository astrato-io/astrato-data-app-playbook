# Business questions — UK Air Quality (AURN)

8 stored questions. Full definitions are under `businessQuestions` in [layer.json](layer.json).
Build every chart from one of these (or add one) rather than composing ad-hoc queries in the app.

## How did each pollutant change year on year?

Annual mean of each pollutant and the DAQI with its % change against the previous calendar year (governed YoY measures on the Reading Year Axis).

- **Measures:** NO2 Mean YoY %, PM2.5 Mean YoY %, PM10 Mean YoY %, O3 Mean YoY %, DAQI Mean YoY %, Days at DAQI High or Worse YoY %
- **By:** Reading Year Axis

## How did NO2 and PM2.5 change month on month?

Monthly mean NO2, PM2.5 and DAQI with % change against the previous month (month-on-month, not year-on-year).

- **Measures:** NO2 Mean MoM %, PM2.5 Mean MoM %, DAQI Mean MoM %
- **By:** Reading Month Axis

## How does air quality compare by region?

Monitoring sites, mean DAQI, NO2 and PM2.5, and site-days at DAQI High or worse by UK-AIR region.

- **Measures:** Monitoring Sites, Mean DAQI, NO2 Mean, PM2.5 Mean, Days at DAQI High or Worse
- **By:** Region

## How does the network DAQI vary by month?

Mean daily DAQI for every year and month: the monthly strip.

- **Measures:** Mean DAQI
- **By:** Year, Month

## How many days fall in each NO2 band against the WHO guideline?

Site-days by NO2 daily mean band relative to the WHO 24-hour guideline (25 ug/m3), in band order.

- **Measures:** Site-Days
- **By:** NO2 Band vs WHO

## How many days fall in each PM2.5 band against the WHO guideline?

Site-days by PM2.5 daily mean band relative to the WHO 24-hour guideline (15 ug/m3), in band order.

- **Measures:** Site-Days
- **By:** PM2.5 Band vs WHO

## What are the network headline air-quality figures each year?

Sites reporting, mean DAQI, mean NO2/PM2.5/PM10/O3, share of days at Moderate DAQI or worse, and site-days at DAQI High or worse, per year. The KPI row.

- **Measures:** Monitoring Sites, Mean DAQI, NO2 Mean, PM2.5 Mean, PM10 Mean, O3 Mean, Share of Days Moderate or Worse, Days at DAQI High or Worse
- **By:** Year

## Which sites are cleanest and most polluted?

Per monitoring site: mean NO2, PM2.5, PM10, O3 and DAQI with site-days above WHO 24h guidelines.

- **Measures:** NO2 Mean, PM2.5 Mean, PM10 Mean, O3 Mean, Mean DAQI, NO2 Days Above WHO 24h
- **By:** Site, Site Code, Site Type, Region
