# Shop details review (production, 2026-12-08)

`scripts/update-shop-details.ts` applies this list in one transaction. It never deletes anything, and never changes addresses, tags, text or visibility. Every write re-checks the value it expects, so admin edits made after the dry run are left alone.

```
pnpm update-shop-details           # dry run
pnpm update-shop-details --apply   # write
```

## Sectors

**New**
- **Land & Environment** (olive): green space, gardens, composting.
- **Everyday Services** (violet): moving, security, events.
- **Community Finance** (gold): cooperative and community lending.

**Renamed**
- "Food & Land" → **"Food & Farming"**. The slug stays `food-land`, so shared map links keep working.

**Olive needs this branch.** Olive is a new palette color in `src/lib/constants/shop-sectors.ts`. Until this branch is deployed, production draws Land & Environment pins in neutral gray. Locally they're olive.

| Sector | Shops |
|---|---|
| Food & Farming | Deeply Rooted Produce, Home Ec Detroit, Indigo Culinary |
| Land & Environment | Detroit Pollinator Company, Rescue MI Nature Now, Scrap Soils |
| Clothing & Adornment | OLIVE MODE, One Custom City, Pingree Detroit, Raggedy Bags, Stitching Up Detroit, Trend Anomaly, Visual Noise; already set: Racism Must Die, The LuvGluv |
| Home & Building | Brick + Beam Detroit, Building Cooperatively (not public), Happy Bamboo; already set: Unique Monique |
| Art & Culture | Art of FunkyPhil, Black Portal, Dabls MBAD ⚠, PinkArt, Ricky Blanding Ceramics, reuben telushkin, Judy Sledge Designs ⚠, Talking Dolls Studio |
| Health & Care | SkinbarVII, Everette's ⚠, Dulce Detroit Childcare ⚠; already set: Imani ya Kupinga |
| Everyday Services | Handy Relocations, Dream Your Theme, Joyce Security Group (moved from Community & Learning) |
| Community Finance | Detroit Community Wealth Fund |
| Community & Learning | Community Tech Consultants |

⚠ Judgment calls:
- **Dabls:** beads and jewelry could make it Clothing & Adornment.
- **Judy Sledge:** her shop is down, so this couldn't be confirmed.
- **Everette's:** hair could count as adornment.
- **Dulce:** could be Community & Learning.

## Selling online, shipping and service radius

A small business that sells online and doesn't say where it ships is treated as shipping across the US.

| Shop | Sells online | Ships to | Radius | Basis |
|---|---|---|---|---|
| Happy Bamboo | yes | US | | site: "We ship to all 50 states and Washington, D.C." |
| The LuvGluv | yes | Worldwide | | shipping policy: "pleased to offer international shipping" |
| Trend Anomaly | yes | Worldwide | | shipping policy lists United States and International |
| Unique Monique | yes | US | | FAQ: "domestic orders" |
| Pingree, One Custom City, Racism Must Die, SkinbarVII, OLIVE MODE, Indigo Culinary, Raggedy Bags, Dabls MBAD, Black Portal, Rescue MI Nature Now | yes | US | | online store, destinations not stated (US default) |
| Handy Relocations | | US & Canada | 25 mi | site: "WE SERVE THE DETROIT AREA!" and moves "anywhere across the U.S. or Canada!" |
| Detroit Pollinator Company | | US | 25 mi | local projects; consults and travels nationwide (team knowledge) |
| Joyce Security Group | | | 35 mi | reaches as far as Ypsilanti (team knowledge) |
| Dulce Detroit Childcare | | | 25 mi | "Tri-County Detroit area" |
| Dream Your Theme | | | 25 mi | "Serving the Metro Detroit area" |
| Deeply Rooted Produce | | | 25 mi | mobile grocery around Detroit (team knowledge) |
| Brick + Beam Detroit | | | 25 mi | Detroit rehab community (team knowledge) |

Racism Must Die becomes "online-only" on the map: it sells online, isn't a storefront, and has no radius.

For a service business (moving, consulting), "Ships to" really means how far it reaches. The map labels it as shipping for now. Rewording is a Phase 2 item.

## Profile fixes (in the script, `PROFILE_FIXES`)

These four admin edits didn't reach production, so the script applies them
instead. Each runs only while the field still holds the value it was reviewed
with. Afterwards, run `pnpm geocode-shops` so the changed addresses get new
coordinates. Handy Relocations' office street stays stored, but neither the
geocoder nor the profile uses it once the shop is an Area.

**Everette's**
- Set Street to `227 Iron St`, Additional to `#133`, ZIP to `48207`, and keep the location type as Storefront.
- The stored street seems to include "ste 133". That's likely why it only geocoded to the city.

**Handy Relocations**
- Change Location type to **Area**. Customers call to book, and the office isn't a place to visit.
- The 25-mile circle then shows around Detroit. "Visit in person" stops counting them, and "Comes to you" starts.

**Community Tech Consultants**
- Rename the shop to **Community Tech Consultants**, and put "University of Michigan, Jefferson East, Inc. & Live6 Alliance" in the owner name.
- Set Location type to **Area**, City to Detroit and State to MI. They take inquiries and meet by appointment or on Zoom, so it shows under "Comes to you / by appointment" with a general Detroit pin. Today it has no address, so it's missing from the map entirely.
- Optional: add a 25-mile radius if they only serve Detroit businesses.

**OLIVE MODE**
- The website field points to olivemodeboutique.com, which returns HTTP 402.
- The live store is https://olive-mode.simplepress.dev/. Update the website field if that's the address customers should use.

## Other gaps (for owners)

**Contact**
- Joyce Security Group has no website, email or phone.
- No email or phone: Judy Sledge, PinkArt, Racism Must Die, Talking Dolls, reuben telushkin.
- No website: Art of FunkyPhil, Dream Your Theme, Home Ec Detroit, Joyce Security, Stitching Up Detroit.

**Websites**
- Ricky Blanding Ceramics' website returns 404.
- Judy Sledge's shop says it's down for maintenance.

**Profile text**
- No description, though each has a bio: Judy Sledge, Ricky Blanding Ceramics, reuben telushkin.

**Tags** (in the script, `TAG_RENAMES`)
- The sign-up form saved "Female Owned", but the admin checklist and the map filter use "Woman Owned". The form now uses "Woman Owned".
- The script renames the old tag. Detroit Community Wealth Fund loses its duplicate. Imani ya Kupinga only had "Female Owned", so it now shows under the map's Woman Owned filter.
- "LGBTQ/Gender neutral" and "Carbon neutral/sustainability..." also come from the sign-up form and aren't in the map's attribute list yet.
