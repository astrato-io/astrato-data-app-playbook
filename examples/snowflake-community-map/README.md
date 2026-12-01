# Snowflake Data Superheroes & Community Map

A developer community manager, or anyone looking for a meetup, asks: *where are the Snowflake
Data Superheroes and the Snowflake User Groups, and which experts are near a given group?* The app
is a full-screen map with a toggle between the two, region chips, a search, "Near me", a card for
whatever is clicked, and a story mode that plays the data as a slideshow.

**No data or personal details are in this repository.** Both lists are public Snowflake community
listings (the Data Superheroes directory and the User Groups chapter pages) that you load
yourself. The Superheroes list holds people's names, employers, job titles and LinkedIn links:
keep your copy current and the published app to an audience allowed to see it. The screenshots of
the heroes list and the group card below use made-up "Sample Hero" rows from the dev-only
`?preview` mode.

**An explorer with a map and a story mode, and no mounted Astrato objects**: two raw-dimension
reads at boot, drawn as Leaflet markers. A hand-written Astrato App on Vite, the public
`@astrato-io/app-runtime` and npm Leaflet.

<p>
  <img src="screenshots/heroes.png" width="240" alt="Data Superheroes mode in the dev-only preview: a world map of pulsing hero dots, the side panel with three figures, region chips, search, Near me and a list of made-up Sample Hero rows with job, company, city and distance">
  <img src="screenshots/groups.png" width="240" alt="User Groups mode: snowflake pins for the 73 user groups worldwide, the panel with 73 groups, 35 countries and heroes within 100 km, area chips and the list of groups by city">
  <img src="screenshots/group-card.png" width="240" alt="A group card for London in the dev-only preview: the map flown to the pin, the card listing made-up Sample Hero rows within 500 km and the chapter page link">
  <img src="screenshots/story.png" width="240" alt="Story mode, first slide: the total number of Data Superheroes on the map with the player controls (previous, pause, next, loop), slide 1 of 12 and Exit story">
</p>

## How it behaves

- **The toggle** swaps the markers with a fade and a staggered pop-in, resets the chips and search, and refits the map. `?mode=groups` opens on user groups.
- **Region chips and search** filter the markers, the list and the three figures (which count up). Enter in the search refits the map.
- **Click** a dot, pin or list row: the map flies there, a ring marks it and a card opens. A group's card lists the heroes within 500 km and links its chapter page (a QR code on hover); a hero's card shows job title, company, city and LinkedIn link and names the nearest user group.
- **Near me** asks the browser for a location only when pressed and selects the nearest group or hero.
- **Story mode** (Play story) is a slideshow built from what was read: the total, each region in turn (the map filters to it), the busiest city, the groups, a city with heroes but no group nearby, and how many heroes have a group within 100 km. Eight seconds a slide; play / pause, previous / next, a loop button and the arrow keys. Escape leaves it.
- A sun / moon button switches to a midnight-blue night theme and remembers the choice; snow and every animation stop under `prefers-reduced-motion`. On a phone the panel is a sheet under the map.

## Worth copying

**A story written by the data** ([story.ts:43](project/src/story.ts#L43)): every slide's numbers
and places come from what was read, so the story stays true when the listings change.

**flyTo that lands in the open** ([map.ts:236](project/src/map.ts#L236)): the target is shifted so
the point ends up clear of the side panel or the story card; under reduced motion it jumps.

**Stable jitter** ([data.ts:42](project/src/data.ts#L42)): a hash of the id nudges each dot a few
km, so people in one city fan out instead of stacking, while distances use the true position.

**Name lookup that survives either kind of layer** ([fields.ts:73](project/src/fields.ts#L73)):
case, spaces and underscores are ignored, so the app runs on a layer imported from a Snowflake
semantic view (`HERO_ID`) or built by hand (`Hero Id`). A missing field fails at boot and names
what the layer does have.

**Animated Leaflet markers** ([map.ts:152](project/src/map.ts#L152)): every marker is a `divIcon`
with its animation on an inner element, because Leaflet owns the marker's own `transform`; past
400 heroes the pulse is switched off.

## Semantic layer

[layers/snowflake-community-map](../../layers/snowflake-community-map/): two unjoined views
(`HEROES`, `USER_GROUPS`), 18 dimensions, 2 counts, no stored questions. The original layer was
imported from the Snowflake semantic view in
[project/sql/semantic-view.sql](project/sql/semantic-view.sql); point its two table names at
your own copies.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, leaflet, vite
npm run dev                # then open http://localhost:5173/?preview to see the look with made-up heroes, no layer needed
# with your own layer: set semanticLayerId in astrato.json (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

## Caveats

The full list is in [example.yaml](example.yaml). The main ones:

- **Load the data yourself** from the public listings; nothing is included, and the hero list is personal data.
- The published demo carries the Snowflake Data Superheroes logo, a mascot and polar-bear art on fourteen cities. That art is not licensed for redistribution, so this copy shows a text title and draws bears only for images you add to `src/assets/bears/` ([config.ts:73](project/src/config.ts#L73)).
- Filters, search and distances run in the browser over one read of up to 10,000 rows.

## Data source

Public Snowflake community listings: the Data Superheroes directory and the Snowflake User Groups
chapter pages. Not included in this repository.
