# Artisan Map boundary overlays

Static GeoJSON files for the Artisan Map's **Layers** menu (`?layer=`). Each file is
fetched only when someone switches its layer on. The ZIP file is also fetched when a
shop card lists the ZIP codes its service area covers (`_lib/service-zips.ts`). Layer config lives in
`src/app/(site)/tools/artisan-map/_lib/boundaries.ts`.

If a file is missing or broken, the map keeps working. The Layers menu shows a short
"aren't available" notice for that layer.

## Expected files

| Layer (`?layer=`) | File                                   | Suggested source                                                                   |
| ----------------- | -------------------------------------- | ---------------------------------------------------------------------------------- |
| `council`         | `detroit-council-districts.v1.geojson` | data.detroitmi.gov: "City Council Districts"                                       |
| `neighborhoods`   | `detroit-neighborhoods.v1.geojson`     | data.detroitmi.gov: "Current City of Detroit Neighborhoods"                        |
| `zip`             | `detroit-zip-codes.v1.geojson`         | U.S. Census Bureau TIGER/Line ZCTA (ZIP Code Tabulation Areas), clipped to Detroit |

### Current cut (v1, built 2026-12-08)

All three came straight from each publisher's ArcGIS query service, which simplifies and
reprojects on the server (`outSR=4326`, `geometryPrecision=5`, `maxAllowableOffset`), so
no GIS tooling was needed. A short script then kept only `label` and added one label
Point per area.

| File          | Query                                                                                                                                                                                                                                                                                                                                                                                               | Label                           |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| council       | `services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/city_council_districts_2026/FeatureServer/0/query?where=1=1&outFields=district_number&outSR=4326&geometryPrecision=5&maxAllowableOffset=0.0001&f=geojson` (the 2026 districts, in effect from January 1, 2026)                                                                                                                          | `"District " + district_number` |
| neighborhoods | `services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/Current_City_of_Detroit_Neighborhoods/FeatureServer/0/query?where=1=1&outFields=nhood_name&outSR=4326&geometryPrecision=5&maxAllowableOffset=0.00008&f=geojson`                                                                                                                                                                         | `nhood_name`                    |
| zip           | `tigerweb.geo.census.gov/arcgis/rest/services/Census2020/tigerWMS_Census2020/MapServer/84/query?where=1=1&geometry=-83.2877,42.2551,-82.9105,42.4502&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=ZCTA5&outSR=4326&geometryPrecision=5&maxAllowableOffset=0.0002&f=geojson` (every 2020 ZCTA touching the Detroit box, so nearby suburbs are included) | `ZCTA5`                         |

The City's dataset pages list "No License Provided"; the City publishes them as open data
and the map credits "City of Detroit Open Data" while either layer is on.

To publish a new cut, bump the version (`.v2.geojson`) and update the `url` in
`boundaries.ts`, so browsers don't keep a cached copy.

## Format

- One `FeatureCollection` in WGS84 (lng/lat), coordinates rounded to about 5 decimals.
- **Polygon / MultiPolygon features** carry a single property, `label`
  (e.g. `"District 5"`, `"Corktown"`, `"48226"`). Drop every other property.
- **Point features**, one per area, carry the same `label` and sit _inside_ their
  polygon. They're where the text label is drawn. Without them the map falls back to
  placing labels itself, which is less tidy for odd shapes.
- Keep each file under **150 KB**: simplify until it looks right at zoom 10–14.

## Example (mapshaper)

Check the source's field names first with `mapshaper raw/council.geojson -info`, then
swap them into the `-each` expression:

```sh
mapshaper raw/council.geojson \
  -proj wgs84 \
  -simplify 10% keep-shapes \
  -each 'label = "District " + district_number' \
  -filter-fields label \
  -points inner + name=labels \
  -o target=* combine-layers format=geojson precision=0.00001 \
     detroit-council-districts.v1.geojson
```

For ZIP codes, start from the national ZCTA shapefile and keep only Detroit's, e.g.
`-clip bbox=-83.2877,42.2551,-82.9105,42.4502` (or `-filter` on a list of Detroit
ZIPs), then `-each 'label = ZCTA5CE20'` and the same steps as above.

## Ships-to coverage regions

`public/map/coverage/coverage-regions.v1.geojson` drives the "Shipping" view
(`?view=shipping`). It holds Michigan, the United States and Canada, each with
`region` (`MI` / `US` / `CA`) and `label` properties, plus one label Point per region.
"Worldwide" is drawn in code, not stored here. If the file is missing, the view falls
back to proportional circles at fixed centroids.

Source: Natural Earth 1:50m Admin-0 countries and Admin-1 states/provinces (public
domain). Built with:

```sh
mapshaper ne_50m_admin_0_countries.shp -filter 'ADM0_A3=="USA"||ADM0_A3=="CAN"' \
  -each 'region = ADM0_A3=="USA" ? "US" : "CA", label = ADM0_A3=="USA" ? "United States" : "Canada"' \
  -filter-fields region,label -o countries.json format=geojson
mapshaper ne_50m_admin_1_states_provinces.shp -filter 'name=="Michigan" && adm0_a3=="USA"' \
  -each 'region="MI", label="Michigan"' -filter-fields region,label -o mi.json format=geojson
mapshaper -i countries.json mi.json combine-files -merge-layers -simplify 20% keep-shapes \
  -points inner + name=labels \
  -o target=* combine-layers format=geojson precision=0.001 coverage-regions.v1.geojson
```

## Licences

Check each dataset's terms on its source page and update `license` in
`boundaries.ts` if needed. TIGER/Line files are U.S. Government works (public
domain). The source is credited in the map's attribution while a layer is on.
