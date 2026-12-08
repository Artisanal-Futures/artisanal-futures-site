/**
 * Set up shop sectors and fill in shop sectors and "how to buy" details
 * (sells online, ships to, service radius) from a reviewed list. See
 * scripts/data/shop-details-review.md for where each value came from.
 *
 * Usage:
 *
 *   pnpm update-shop-details           # dry run: print what would change
 *   pnpm update-shop-details --apply   # write it, in one transaction
 *
 * Only adds information. A shop field is written only while it still holds
 * its default (no sector, not selling online, ships nowhere, no radius), with
 * one exception: a sector listed with `fromSector` moves a shop out of that
 * one sector, an agreed recategorisation. Sectors are created only if their
 * slug is free, and the one rename only happens while the old name is still
 * in place. `PROFILE_FIXES` corrects four specific profiles (a name, a
 * location type, a street line, a website), each only while the field still
 * holds the value it was reviewed with. Every write re-checks the value it
 * expects, so an admin edit made after the dry run is left alone, and a second
 * run changes nothing. `TAG_RENAMES` rewrites old tag wording to the map's
 * (no tag's meaning is dropped). Never deletes, and never touches
 * descriptions or visibility.
 */

import type { ShippingScope, ShopLocationType } from "../generated/prisma";
import type { SectorColorKey } from "../src/lib/constants/shop-sectors";

import { PrismaClient } from "../generated/prisma";

/** Sectors added to fit the members and the solidarity-economy map. */
const NEW_SECTORS: {
  slug: string;
  name: string;
  shortName: string;
  description: string;
  colorKey: SectorColorKey;
}[] = [
  {
    slug: "land-environment",
    name: "Land & Environment",
    shortName: "Land",
    description:
      "Green space, gardens, composting and caring for the land and environment.",
    colorKey: "olive",
  },
  {
    slug: "everyday-services",
    name: "Everyday Services",
    shortName: "Services",
    description:
      "Practical services people hire: moving, security, events and more.",
    colorKey: "violet",
  },
  {
    slug: "community-finance",
    name: "Community Finance",
    shortName: "Finance",
    description:
      "Cooperative and community lending, investment and economic justice.",
    colorKey: "gold",
  },
];

/** Renames by slug (the slug never changes, so shared map links survive). */
const RENAMES: {
  slug: string;
  from: string;
  name: string;
  shortName: string;
  description: string;
}[] = [
  {
    slug: "food-land",
    from: "Food & Land",
    name: "Food & Farming",
    shortName: "Food",
    description: "Growing, making and sharing food.",
  },
];

type Change = {
  /** Shop slug (stable; the public URL is /shops/{slug}). */
  shop: string;
  /** ShopSector slug. */
  sector?: string;
  /** Also move the shop when it currently has this sector (by slug). */
  fromSector?: string;
  sellsOnline?: boolean;
  shipsTo?: ShippingScope;
  serviceRadiusMiles?: number;
};

const SECTORS: Change[] = [
  // Food & Farming
  { shop: "deeply-rooted-produce", sector: "food-land" },
  { shop: "home-ec-detroit", sector: "food-land" },
  { shop: "indigo-culinary", sector: "food-land" },

  // Land & Environment
  { shop: "detroit-pollinator-company", sector: "land-environment" },
  { shop: "rescue-mi-nature-now", sector: "land-environment" },
  { shop: "scrap-soils", sector: "land-environment" },

  // Clothing & Adornment
  { shop: "olive-mode-boutique", sector: "clothing-adornment" },
  { shop: "one-custom-city", sector: "clothing-adornment" },
  { shop: "pingree-detroit", sector: "clothing-adornment" },
  { shop: "raggedy-bags", sector: "clothing-adornment" },
  { shop: "stitching-up-detroit", sector: "clothing-adornment" },
  { shop: "trend-anomaly", sector: "clothing-adornment" },
  { shop: "visual-noise-detroit", sector: "clothing-adornment" },

  // Home & Building
  { shop: "brick-beam-detroit", sector: "home-building" },
  { shop: "building-cooperatively", sector: "home-building" },
  { shop: "happy-bamboo", sector: "home-building" },

  // Art & Culture
  { shop: "art-of-funkyphil", sector: "art-culture" },
  { shop: "black-portal", sector: "art-culture" },
  { shop: "dabls-mbad-african-bead-museum", sector: "art-culture" },
  { shop: "pinkart", sector: "art-culture" },
  { shop: "ricky-blanding-ceramics", sector: "art-culture" },
  { shop: "reuben-telushkin", sector: "art-culture" },
  { shop: "judy-sledge-designs", sector: "art-culture" },
  // Artist residency and festival organizer.
  { shop: "talking-dolls-studio", sector: "art-culture" },

  // Health & Care ("beauty, wellness and care for bodies and minds")
  { shop: "skinbarvii", sector: "health-care" },
  { shop: "everette-s-braiding-locing-salon", sector: "health-care" },
  { shop: "dulce-detroit-childcare", sector: "health-care" },

  // Everyday Services
  { shop: "handy-relocations", sector: "everyday-services" },
  { shop: "dream-your-theme", sector: "everyday-services" },
  {
    shop: "joyce-security-group",
    sector: "everyday-services",
    fromSector: "community-learning",
  },

  // Community Finance
  { shop: "detroit-community-wealth-fund", sector: "community-finance" },

  // Community & Learning
  {
    shop: "university-of-michigan-jefferson-east-inc-and-live6-alliance",
    sector: "community-learning",
  },
];

/**
 * How to buy, from each shop's own site or from what the team knows of the
 * shop (sources in scripts/data/shop-details-review.md). A small business
 * selling online that doesn't say where it ships is taken to ship across
 * the US.
 */
const REACH: Change[] = [
  // "We ship to all 50 states and Washington, D.C."
  { shop: "happy-bamboo", sellsOnline: true, shipsTo: "US" },
  // Shipping policy: "pleased to offer international shipping"
  { shop: "the-luv-gluv", sellsOnline: true, shipsTo: "INTERNATIONAL" },
  // Shipping policy lists "United States" and "International"
  { shop: "trend-anomaly", sellsOnline: true, shipsTo: "INTERNATIONAL" },
  // FAQ covers "domestic orders"
  { shop: "unique-monique", sellsOnline: true, shipsTo: "US" },
  // Online store; destinations not stated, so US by default
  { shop: "pingree-detroit", sellsOnline: true, shipsTo: "US" },
  { shop: "one-custom-city", sellsOnline: true, shipsTo: "US" },
  { shop: "racism-must-die", sellsOnline: true, shipsTo: "US" },
  { shop: "skinbarvii", sellsOnline: true, shipsTo: "US" },
  { shop: "olive-mode-boutique", sellsOnline: true, shipsTo: "US" },
  { shop: "indigo-culinary", sellsOnline: true, shipsTo: "US" },
  { shop: "raggedy-bags", sellsOnline: true, shipsTo: "US" },
  { shop: "dabls-mbad-african-bead-museum", sellsOnline: true, shipsTo: "US" },
  { shop: "black-portal", sellsOnline: true, shipsTo: "US" },
  { shop: "rescue-mi-nature-now", sellsOnline: true, shipsTo: "US" },
  // "WE SERVE THE DETROIT AREA!" and moves "anywhere across the U.S. or Canada!"
  { shop: "handy-relocations", serviceRadiusMiles: 25, shipsTo: "US_CANADA" },
  // "Tri-County Detroit area"
  { shop: "dulce-detroit-childcare", serviceRadiusMiles: 25 },
  // "Serving the Metro Detroit area"
  { shop: "dream-your-theme", serviceRadiusMiles: 25 },
  // Works as far out as Ypsilanti (~35 mi from Detroit)
  { shop: "joyce-security-group", serviceRadiusMiles: 35 },
  // Mobile grocery around Detroit
  { shop: "deeply-rooted-produce", serviceRadiusMiles: 25 },
  { shop: "brick-beam-detroit", serviceRadiusMiles: 25 },
  // Local projects, and consults (and travels) nationwide
  { shop: "detroit-pollinator-company", serviceRadiusMiles: 25, shipsTo: "US" },
];

/**
 * Profile corrections agreed with the team, each written only while the
 * field still holds the `from` value (so an admin edit wins). Run
 * `pnpm geocode-shops` afterwards: a changed address or location type needs
 * new coordinates.
 */
type Swap<T> = { from: T; to: T };
type ProfileFix = {
  shop: string;
  /** Why, for the dry-run output. */
  note: string;
  fields?: {
    name?: Swap<string>;
    ownerName?: Swap<string>;
    website?: Swap<string | null>;
    locationType?: Swap<ShopLocationType>;
  };
  address?: {
    address?: Swap<string | null>;
    additional?: Swap<string | null>;
    city?: Swap<string | null>;
    state?: Swap<string | null>;
  };
};

const PROFILE_FIXES: ProfileFix[] = [
  {
    shop: "university-of-michigan-jefferson-east-inc-and-live6-alliance",
    note: "name and owner were swapped; appointments and Zoom around Detroit",
    fields: {
      name: {
        from: "University of Michigan, Jefferson East, Inc. and Live6 Alliance",
        to: "Community Tech Consultants",
      },
      ownerName: {
        from: "Community Tech Consultants",
        to: "University of Michigan, Jefferson East, Inc. & Live6 Alliance",
      },
      locationType: { from: "HOME_BASED", to: "AREA" },
    },
    address: {
      city: { from: "", to: "Detroit" },
      state: { from: "", to: "MI" },
    },
  },
  {
    shop: "handy-relocations",
    note: "customers call to book; the office isn't a place to visit",
    fields: { locationType: { from: "STOREFRONT", to: "AREA" } },
  },
  {
    shop: "everette-s-braiding-locing-salon",
    note: "the suite in the street line kept it from geocoding to the street",
    address: {
      address: { from: "227 Iron St. STE 133", to: "227 Iron St" },
      additional: { from: null, to: "#133" },
    },
  },
  {
    shop: "olive-mode-boutique",
    note: "olivemodeboutique.com returns 402; the store is on SimplePress",
    fields: {
      website: {
        from: "https://olivemodeboutique.com",
        to: "https://olive-mode.simplepress.dev/",
      },
    },
  },
];

/** `{ field: from }` and `{ field: to }` for the swaps whose current value is `from`. */
function plannedSwaps<T extends Record<string, Swap<unknown> | undefined>>(
  swaps: T | undefined,
  current: Record<string, unknown> | null,
  lines: string[],
): { where: Record<string, unknown>; data: Record<string, unknown> } {
  const where: Record<string, unknown> = {};
  const data: Record<string, unknown> = {};
  for (const [field, swap] of Object.entries(swaps ?? {})) {
    if (!swap) continue;
    const value = current?.[field] ?? null;
    if (value === swap.to) continue;
    if (value !== swap.from) {
      lines.push(`skip ${field}: now ${JSON.stringify(value)}`);
      continue;
    }
    where[field] = swap.from;
    data[field] = swap.to;
    lines.push(
      `${field}: ${JSON.stringify(swap.from)} -> ${JSON.stringify(swap.to)}`,
    );
  }
  return { where, data };
}

/**
 * Tag wording to bring in line with STORE_ATTRIBUTES (the admin checklist and
 * the map's attribute filter). The sign-up form used to save "Female Owned"
 * and a sentence-long sustainability tag, which the map couldn't filter on. Renamed rather than removed, and deduplicated,
 * so a shop keeps the meaning whether or not it also has the new tag.
 */
const TAG_RENAMES: { from: string; to: string }[] = [
  { from: "Female Owned", to: "Woman Owned" },
  {
    from: "Carbon neutral/sustainability and environmental friendliness",
    to: "Sustainability",
  },
];

/** `tags` with each rename applied, first occurrence kept. */
function renameTags(tags: readonly string[]): string[] {
  const renamed = tags.map(
    (tag) => TAG_RENAMES.find((rename) => rename.from === tag)?.to ?? tag,
  );
  return [...new Set(renamed)];
}

/** Merge entries for the same shop so each shop gets one update. */
function byShop(changes: Change[]): Map<string, Change> {
  const merged = new Map<string, Change>();
  for (const change of changes) {
    merged.set(change.shop, { ...merged.get(change.shop), ...change });
  }
  return merged;
}

type Update = {
  id: string;
  name: string;
  /** Sector slug to set, and the sector id the shop must still have. */
  sector?: { slug: string; expectedId: string | null };
  data: {
    sellsOnline?: boolean;
    shipsTo?: ShippingScope;
    serviceRadiusMiles?: number;
  };
};

async function main() {
  const apply = process.argv.includes("--apply");
  const db = new PrismaClient();

  try {
    console.log(apply ? "Applying.\n" : "Dry run: pass --apply to save.\n");

    let problems = 0;
    const existing = await db.shopSector.findMany({
      select: { id: true, slug: true, name: true, sortOrder: true },
    });
    const sectorBySlug = new Map(existing.map((s) => [s.slug, s]));
    const sectorSlugById = new Map(existing.map((s) => [s.id, s.slug]));

    // --- Sectors -------------------------------------------------------------

    console.log("Sectors:");
    const toCreate = NEW_SECTORS.filter((sector) => {
      if (sectorBySlug.has(sector.slug)) {
        console.log(`  ${sector.slug}: exists, left as is`);
        return false;
      }
      const sameName = existing.find((s) => s.name === sector.name);
      if (sameName) {
        console.log(
          `  ! ${sector.slug}: "${sector.name}" is already the name of ${sameName.slug}`,
        );
        problems += 1;
        return false;
      }
      console.log(
        `  ${sector.slug}: create "${sector.name}" (${sector.colorKey})`,
      );
      return true;
    });
    const toRename = RENAMES.filter((rename) => {
      const current = sectorBySlug.get(rename.slug);
      if (current?.name !== rename.from) {
        console.log(
          `  ${rename.slug}: rename skipped, it is "${current?.name ?? "missing"}"`,
        );
        return false;
      }
      console.log(
        `  ${rename.slug}: rename "${rename.from}" -> "${rename.name}"`,
      );
      return true;
    });
    const knownSlugs = new Set([
      ...sectorBySlug.keys(),
      ...toCreate.map((s) => s.slug),
    ]);

    // --- Shops ---------------------------------------------------------------

    const changes = byShop([...SECTORS, ...REACH]);
    const shops = await db.shop.findMany({
      where: { slug: { in: [...changes.keys()] } },
      select: {
        id: true,
        slug: true,
        name: true,
        sectorId: true,
        sellsOnline: true,
        shipsTo: true,
        serviceRadiusMiles: true,
      },
    });
    const shopBySlug = new Map(shops.map((s) => [s.slug, s]));

    console.log("\nShops:");
    const updates: Update[] = [];
    for (const [slug, change] of changes) {
      const shop = shopBySlug.get(slug);
      if (!shop) {
        console.log(`  ! ${slug}: no shop with this slug`);
        problems += 1;
        continue;
      }

      const update: Update = { id: shop.id, name: shop.name, data: {} };
      const lines: string[] = [];

      if (change.sector !== undefined) {
        const currentSlug = shop.sectorId
          ? (sectorSlugById.get(shop.sectorId) ?? shop.sectorId)
          : null;
        if (!knownSlugs.has(change.sector)) {
          lines.push(`! sector "${change.sector}" does not exist`);
          problems += 1;
        } else if (currentSlug === change.sector) {
          // Already there.
        } else if (
          currentSlug === null ||
          (change.fromSector && currentSlug === change.fromSector)
        ) {
          update.sector = { slug: change.sector, expectedId: shop.sectorId };
          lines.push(`sector: ${currentSlug ?? "Other"} -> ${change.sector}`);
        } else {
          lines.push(`skip sector: already ${currentSlug}`);
        }
      }

      if (change.sellsOnline !== undefined) {
        if (!shop.sellsOnline && change.sellsOnline) {
          update.data.sellsOnline = true;
          lines.push("sellsOnline: false -> true");
        } else if (shop.sellsOnline !== change.sellsOnline) {
          lines.push(`skip sellsOnline: already ${shop.sellsOnline}`);
        }
      }

      if (change.shipsTo !== undefined) {
        if (shop.shipsTo === "NONE" && change.shipsTo !== "NONE") {
          update.data.shipsTo = change.shipsTo;
          lines.push(`shipsTo: NONE -> ${change.shipsTo}`);
        } else if (shop.shipsTo !== change.shipsTo) {
          lines.push(`skip shipsTo: already ${shop.shipsTo}`);
        }
      }

      if (change.serviceRadiusMiles !== undefined) {
        if (shop.serviceRadiusMiles === null) {
          update.data.serviceRadiusMiles = change.serviceRadiusMiles;
          lines.push(
            `serviceRadiusMiles: none -> ${change.serviceRadiusMiles}`,
          );
        } else if (shop.serviceRadiusMiles !== change.serviceRadiusMiles) {
          lines.push(
            `skip serviceRadiusMiles: already ${shop.serviceRadiusMiles}`,
          );
        }
      }

      console.log(`  ${shop.name}`);
      for (const line of lines.length ? lines : ["nothing to change"]) {
        console.log(`      ${line}`);
      }

      if (update.sector || Object.keys(update.data).length > 0) {
        updates.push(update);
      }
    }

    console.log("\nProfile fixes:");
    type PlannedFix = {
      id: string;
      name: string;
      shop: { where: Record<string, unknown>; data: Record<string, unknown> };
      address: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      };
    };
    const profileFixes: PlannedFix[] = [];
    for (const fix of PROFILE_FIXES) {
      const shop = await db.shop.findUnique({
        where: { slug: fix.shop },
        select: {
          id: true,
          name: true,
          ownerName: true,
          website: true,
          locationType: true,
          address: {
            select: {
              address: true,
              additional: true,
              city: true,
              state: true,
            },
          },
        },
      });
      if (!shop) {
        console.log(`  ! ${fix.shop}: no shop with this slug`);
        problems += 1;
        continue;
      }
      if (fix.address && !shop.address) {
        console.log(`  ! ${shop.name}: has no address row to correct`);
        problems += 1;
        continue;
      }
      const lines: string[] = [];
      const shopSwaps = plannedSwaps(fix.fields, shop, lines);
      const addressSwaps = plannedSwaps(fix.address, shop.address, lines);
      console.log(`  ${shop.name} (${fix.note})`);
      for (const line of lines.length ? lines : ["nothing to change"]) {
        console.log(`      ${line}`);
      }
      if (
        Object.keys(shopSwaps.data).length > 0 ||
        Object.keys(addressSwaps.data).length > 0
      ) {
        profileFixes.push({
          id: shop.id,
          name: shop.name,
          shop: shopSwaps,
          address: addressSwaps,
        });
      }
    }

    console.log("\nTags:");
    const tagFixes = (
      await db.shop.findMany({
        where: {
          attributeTags: { hasSome: TAG_RENAMES.map((rename) => rename.from) },
        },
        select: { id: true, name: true, attributeTags: true },
        orderBy: { name: "asc" },
      })
    ).map((shop) => {
      const next = renameTags(shop.attributeTags);
      console.log(
        `  ${shop.name}: ${JSON.stringify(shop.attributeTags)} -> ${JSON.stringify(next)}`,
      );
      return { ...shop, next };
    });
    if (tagFixes.length === 0) console.log("  nothing to change");

    console.log(
      `\n${toCreate.length} sector(s) to create, ${toRename.length} to rename, ` +
        `${updates.length} shop(s) to update, ` +
        `${profileFixes.length} profile fix(es), ` +
        `${tagFixes.length} tag fix(es)` +
        `${problems ? `, ${problems} problem(s)` : ""}.`,
    );

    if (!apply) return;
    if (problems > 0) {
      console.log("Not applying: fix the problems above first.");
      process.exitCode = 1;
      return;
    }

    const skipped = await db.$transaction(async (tx) => {
      let sortOrder = Math.max(-1, ...existing.map((s) => s.sortOrder)) + 1;
      const idBySlug = new Map(existing.map((s) => [s.slug, s.id]));

      for (const sector of toCreate) {
        const created = await tx.shopSector.create({
          data: { ...sector, sortOrder },
          select: { id: true },
        });
        idBySlug.set(sector.slug, created.id);
        sortOrder += 1;
      }

      for (const { slug, from, ...data } of toRename) {
        await tx.shopSector.updateMany({ where: { slug, name: from }, data });
      }

      // Each update re-checks the values it relies on, so an admin edit made
      // between the dry run and now is left alone (updateMany matches 0 rows).
      const missed: string[] = [];
      for (const { id, name, sector, data } of updates) {
        const result = await tx.shop.updateMany({
          where: {
            id,
            ...(sector ? { sectorId: sector.expectedId } : {}),
            ...(data.sellsOnline !== undefined ? { sellsOnline: false } : {}),
            ...(data.shipsTo !== undefined ? { shipsTo: "NONE" } : {}),
            ...(data.serviceRadiusMiles !== undefined
              ? { serviceRadiusMiles: null }
              : {}),
          },
          data: {
            ...data,
            ...(sector ? { sectorId: idBySlug.get(sector.slug) } : {}),
          },
        });
        if (result.count === 0) missed.push(name);
      }

      for (const fix of profileFixes) {
        let changed = 0;
        if (Object.keys(fix.shop.data).length > 0) {
          const result = await tx.shop.updateMany({
            where: { id: fix.id, ...fix.shop.where },
            data: fix.shop.data,
          });
          changed += result.count;
        }
        if (Object.keys(fix.address.data).length > 0) {
          const result = await tx.shopAddress.updateMany({
            where: { shopId: fix.id, ...fix.address.where },
            data: fix.address.data,
          });
          changed += result.count;
        }
        if (changed === 0) missed.push(fix.name);
      }

      // Only while the tags are exactly as the dry run saw them.
      for (const { id, name, attributeTags, next } of tagFixes) {
        const result = await tx.shop.updateMany({
          where: { id, attributeTags: { equals: attributeTags } },
          data: { attributeTags: next },
        });
        if (result.count === 0) missed.push(name);
      }
      return missed;
    });

    console.log(
      `Created ${toCreate.length} sector(s), renamed ${toRename.length}, ` +
        `${updates.length + profileFixes.length + tagFixes.length - skipped.length} shop update(s) written.`,
    );
    for (const name of skipped) {
      console.log(`  skipped ${name}: changed since the dry run`);
    }
    if (profileFixes.length > skipped.length) {
      console.log(
        "\nNow run `pnpm geocode-shops` to place the corrected shops.",
      );
    }
  } finally {
    await db.$disconnect();
  }
}

void main();
