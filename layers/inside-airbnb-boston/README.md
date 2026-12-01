# Inside Airbnb – Boston

The layer behind [airbnb-explorer](../../examples/airbnb-explorer/), over the public
[Inside Airbnb](https://insideairbnb.com/) data for Boston.

| View | Table | Grain |
| --- | --- | --- |
| `Listings` | `LISTINGS` | One row per listing: 103 fields from the Inside Airbnb listings file (location, room and property type, host, prices, availability, review scores, policies) |
| `Calendar` | `CALENDAR` | One row per listing and night: price and availability |
| `Reviews` | `REVIEWS` | One row per guest review: date, reviewer and comment |
| `Scores By Category` | `SCORES_BY_CATEGORY` | One row per listing and review-score category |
| `Vw Amenities` | `VW_AMENITIES` | One row per listing and amenity (a database view splitting the listing's amenities list) |
| `Reviews Wordcloud` | `REVIEWS_WORDCLOUD` | Cleaned words from review comments with their frequency |
| `Bnb Zips` | `BNB_ZIPS` | Zip code boundaries as geography |

- **Joins:** every view is many-to-one to `Listings` on the listing id; `Listings` is many-to-one to `Bnb Zips` on zip code.
- **Measures:** `# Listings` is a distinct count of listing ids in `Reviews`, so it counts listings with at least one review, not every listing. `Avg Price` averages the nightly `Calendar` price with fan-out allowed.
- **Dimensions:** `Price Group` buckets `Price Number` into eight bands from $10 to $500 with outer bands; `Accomodates / Beds` is a drill path (guests, beds, bedrooms) whose misspelt name the app refers to.
- **Text that looks numeric.** `Price`, `Number Of Reviews`, `Availability 365`, `Bedrooms`, `Beds`, `Latitude` and `Longitude` are text. Use `Price Number`, `Accommodates Number` and the custom field `AVAILABILITY_365_INT` (a cast) instead, count reviews from `Reviews`, and parse coordinates in the app.
- **Custom fields:** `AVAILABILITY_365_INT` (`CAST(AVAILABILITY_365 AS INTEGER)`), `Summary Short` and `zipcode_len` are expressions, not columns.

## What is left out

The original layer also reads the listings table twice more (`Listings Scores` and a copy, each
99 fields), has a second copy of `Reviews`, a small SQL view of colours, seven more measures
(bootstrap totals and a test measure), fifteen more dimensions and 11 throwaway bar-chart
questions. The app uses none of them, so they are not in `layer.json`.

`layer.json` and `layer.ossie.yaml` were written from a field-by-field read of the published layer
over MCP, not from the server's own export. The database and schema are placeholders
(`YOUR_DATABASE`, `YOUR_SCHEMA`; zip boundaries sat in a separate schema in the original) and the
datasource is the zero id.

## Data source and licence

Source: [Inside Airbnb](https://insideairbnb.com/get-the-data/), Boston, published under the
[Creative Commons Attribution 4.0 International licence](https://creativecommons.org/licenses/by/4.0/).
Inside Airbnb is an independent project, not affiliated with Airbnb. No data is shipped here; see
[DATA-SOURCES.md](../../DATA-SOURCES.md).
