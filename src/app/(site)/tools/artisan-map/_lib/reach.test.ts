/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { MapShop } from "./types";

import {
  formatShipsTo,
  HOW_TO_SHOP,
  HOW_TO_SHOP_PREDICATES,
  matchesHow,
  parseHow,
  parseOnlineView,
  serializeHow,
} from "./reach";
import { mapShop } from "./test-shop";

const reach = (
  overrides: Partial<MapShop["reach"]> = {},
): MapShop["reach"] => ({
  visit: false,
  serviceRadiusMiles: null,
  shipsTo: "NONE",
  sellsOnline: false,
  ...overrides,
});

const matching = (shop: MapShop) =>
  HOW_TO_SHOP.map(({ value }) => value).filter((value) =>
    HOW_TO_SHOP_PREDICATES[value](shop),
  );

describe("HOW_TO_SHOP_PREDICATES", () => {
  it("a storefront is visit, plus ships when it ships", () => {
    assert.deepEqual(matching(mapShop({ reach: reach({ visit: true }) })), [
      "visit",
    ]);
    assert.deepEqual(
      matching(mapShop({ reach: reach({ visit: true, shipsTo: "US" }) })),
      ["visit", "ships"],
    );
  });

  it("a home-based shop that isn't online-only is local", () => {
    assert.deepEqual(matching(mapShop({ reach: reach() })), ["local"]);
  });

  it("an online-only shop is only ships", () => {
    assert.deepEqual(
      matching(
        mapShop({ reach: reach({ sellsOnline: true }), onlineOnly: true }),
      ),
      ["ships"],
    );
  });

  it("a service radius is local, even for a storefront", () => {
    assert.deepEqual(
      matching(
        mapShop({ reach: reach({ visit: true, serviceRadiusMiles: 10 }) }),
      ),
      ["visit", "local"],
    );
  });
});

describe("matchesHow", () => {
  it("matches everything when nothing is selected", () => {
    assert.equal(matchesHow(mapShop(), []), true);
  });

  it("matches any selected option", () => {
    const shop = mapShop({ reach: reach({ visit: true }) });
    assert.equal(matchesHow(shop, ["ships", "visit"]), true);
    assert.equal(matchesHow(shop, ["ships"]), false);
  });
});

describe("parseHow / serializeHow", () => {
  it("keeps known values in display order", () => {
    assert.deepEqual(parseHow(" ships ,visit,nope,visit"), ["visit", "ships"]);
    assert.deepEqual(parseHow(null), []);
    assert.deepEqual(parseHow(""), []);
  });

  it("writes a canonical list, or null when empty", () => {
    assert.equal(serializeHow(["ships", "local"]), "local,ships");
    assert.equal(serializeHow([]), null);
    assert.deepEqual(parseHow(serializeHow(["ships", "visit"])), [
      "visit",
      "ships",
    ]);
  });
});

describe("parseOnlineView", () => {
  it("reads each view and defaults to pins", () => {
    assert.equal(parseOnlineView("panel"), "panel");
    assert.equal(parseOnlineView("pins"), "pins");
    assert.equal(parseOnlineView("coverage"), "coverage");
    assert.equal(parseOnlineView("Panel"), "pins");
    assert.equal(parseOnlineView(null), "pins");
    assert.equal(parseOnlineView(undefined), "pins");
  });
});

describe("formatShipsTo", () => {
  it("describes each scope, and nothing for NONE", () => {
    assert.equal(formatShipsTo("NONE"), null);
    assert.equal(formatShipsTo("MICHIGAN"), "Ships within Michigan");
    assert.equal(formatShipsTo("US"), "Ships across the US");
    assert.equal(formatShipsTo("US_CANADA"), "Ships to the US & Canada");
    assert.equal(formatShipsTo("INTERNATIONAL"), "Ships worldwide");
  });
});
