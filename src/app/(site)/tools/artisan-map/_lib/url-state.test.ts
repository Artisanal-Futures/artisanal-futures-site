/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `it`/`describe` return promises by design */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { TEST_SLUGS } from "./test-shop";
import {
  applyUrlUpdates,
  clearFilterUpdates,
  howUpdates,
  minLinkStrengthUpdates,
  panelUpdates,
  parseList,
  parseMapPanel,
  parseMapUrlState,
  parseMapView,
  parseMinLinkStrength,
  parseViewport,
  selectionUpdates,
  viewportUpdates,
  viewUpdates,
} from "./url-state";

describe("parseMapUrlState", () => {
  it("defaults everything when the query string is empty", () => {
    assert.deepEqual(parseMapUrlState(new URLSearchParams(), TEST_SLUGS), {
      query: "",
      attributes: [],
      how: [],
      sectors: [],
      collab: false,
      offers: [],
      needs: [],
      category: null,
      shop: null,
      place: null,
      viewport: null,
      layer: null,
      areas: false,
      view: "geo",
      minLinkStrength: 1,
      panel: null,
    });
  });

  it("reads every param", () => {
    const state = parseMapUrlState(
      new URLSearchParams(
        "q=pottery&attributes=Black+Owned,Woman+Owned&how=ships,visit&sectors=food-land,bogus" +
          "&collab=1&offers=storage-space,local-delivery,nope&needs=referrals" +
          "&category=Candles&shop=abc&lng=-83.05&lat=42.35&zoom=12&layer=neighborhoods" +
          "&online=coverage&areas=1&view=themes&links=3&panel=online",
      ),
      TEST_SLUGS,
    );
    assert.deepEqual(state, {
      query: "pottery",
      attributes: ["Black Owned", "Woman Owned"],
      how: ["visit", "ships"],
      sectors: ["food-land"],
      collab: true,
      offers: ["Local delivery", "Storage space"],
      needs: ["Referrals"],
      category: "Candles",
      shop: "abc",
      place: null,
      viewport: { longitude: -83.05, latitude: 42.35, zoom: 12 },
      layer: "neighborhoods",
      areas: true,
      view: "themes",
      minLinkStrength: 3,
      panel: "online",
    });
  });
});

describe("how", () => {
  const how = (qs: string) =>
    parseMapUrlState(new URLSearchParams(qs), TEST_SLUGS).how;

  it("keeps known values, de-duplicated, in display order", () => {
    assert.deepEqual(how("how=ships,bogus,local,ships"), ["local", "ships"]);
    assert.deepEqual(how("how="), []);
  });

  it("reads a legacy visit=1 link as Visit in person", () => {
    assert.deepEqual(how("visit=1"), ["visit"]);
    assert.deepEqual(how("visit=true"), []);
  });

  it("prefers how over a legacy visit", () => {
    assert.deepEqual(how("visit=1&how=ships"), ["ships"]);
    assert.deepEqual(how("visit=1&how="), []);
  });

  it("writes how and drops the legacy visit", () => {
    assert.equal(
      applyUrlUpdates("visit=1&q=x", howUpdates(["ships", "visit"])),
      "q=x&how=visit%2Cships",
    );
    assert.equal(applyUrlUpdates("how=local&visit=1", howUpdates([])), "");
  });
});

describe("view params", () => {
  const parse = (qs: string) =>
    parseMapUrlState(new URLSearchParams(qs), TEST_SLUGS);

  it("only treats areas=1 as on", () => {
    assert.equal(parse("areas=1").areas, true);
    assert.equal(parse("areas=true").areas, false);
  });
});

describe("category", () => {
  const category = (qs: string) =>
    parseMapUrlState(new URLSearchParams(qs), TEST_SLUGS).category;

  it("reads a name, trimmed, keeping spaces and ampersands", () => {
    assert.equal(
      category("category=%20Home%20%26%20Garden%20"),
      "Home & Garden",
    );
  });

  it("treats blank and over-long values as no category", () => {
    assert.equal(category("category=%20"), null);
    assert.equal(category(`category=${"x".repeat(121)}`), null);
    assert.equal(category(`category=${"x".repeat(120)}`), "x".repeat(120));
  });
});

describe("layer", () => {
  const layer = (qs: string) =>
    parseMapUrlState(new URLSearchParams(qs), TEST_SLUGS).layer;

  it("reads each known overlay", () => {
    assert.equal(layer("layer=council"), "council");
    assert.equal(layer("layer=neighborhoods"), "neighborhoods");
    assert.equal(layer("layer=zip"), "zip");
  });

  it("ignores unknown, blank and differently-cased values", () => {
    assert.equal(layer("layer=wards"), null);
    assert.equal(layer("layer="), null);
    assert.equal(layer("layer=ZIP"), null);
    assert.equal(layer(""), null);
  });
});

describe("parseViewport", () => {
  const vp = (qs: string) => parseViewport(new URLSearchParams(qs));

  it("reads a complete camera", () => {
    assert.deepEqual(vp("lng=-83.0458&lat=42.3314&zoom=11.5"), {
      longitude: -83.0458,
      latitude: 42.3314,
      zoom: 11.5,
    });
  });

  it("needs all three params", () => {
    assert.equal(vp("lng=-83&lat=42"), null);
    assert.equal(vp("lat=42&zoom=10"), null);
    assert.equal(vp("lng=-83&zoom=10"), null);
    assert.equal(vp(""), null);
  });

  it("rejects blanks and non-decimal numbers", () => {
    assert.equal(vp("lng=&lat=42&zoom=10"), null);
    assert.equal(vp("lng=abc&lat=42&zoom=10"), null);
    assert.equal(vp("lng=0x10&lat=42&zoom=10"), null);
    assert.equal(vp("lng=1e2&lat=42&zoom=10"), null);
    assert.equal(vp("lng=Infinity&lat=42&zoom=10"), null);
  });

  it("range-checks each value", () => {
    assert.equal(vp("lng=181&lat=42&zoom=10"), null);
    assert.equal(vp("lng=-83&lat=86&zoom=10"), null);
    assert.equal(vp("lng=-83&lat=42&zoom=23"), null);
    assert.equal(vp("lng=-83&lat=42&zoom=-1"), null);
    assert.deepEqual(vp("lng=-180&lat=-85&zoom=0"), {
      longitude: -180,
      latitude: -85,
      zoom: 0,
    });
  });
});

describe("viewportUpdates", () => {
  it("rounds to 4 dp for position and 2 dp for zoom, without trailing zeros", () => {
    assert.deepEqual(
      viewportUpdates({
        longitude: -83.045833,
        latitude: 42.331427,
        zoom: 12.0049,
      }),
      { lng: "-83.0458", lat: "42.3314", zoom: "12" },
    );
  });

  it("wraps longitudes past the antimeridian", () => {
    assert.equal(
      viewportUpdates({ longitude: 190, latitude: 0, zoom: 2 }).lng,
      "-170",
    );
  });

  it("round-trips through parseViewport", () => {
    const qs = applyUrlUpdates(
      "",
      viewportUpdates({ longitude: -83.05, latitude: 42.35, zoom: 12.25 }),
    );
    assert.deepEqual(parseViewport(new URLSearchParams(qs)), {
      longitude: -83.05,
      latitude: 42.35,
      zoom: 12.25,
    });
  });
});

describe("parseList", () => {
  it("drops blanks and duplicates", () => {
    assert.deepEqual(parseList("a,,b, a ,"), ["a", "b"]);
    assert.deepEqual(parseList(null), []);
  });
});

describe("applyUrlUpdates", () => {
  it("sets, replaces and removes params, keeping the rest", () => {
    assert.equal(
      applyUrlUpdates("q=old&shop=abc&visit=1", {
        q: "new",
        visit: null,
        sectors: "food-land",
      }),
      "q=new&shop=abc&sectors=food-land",
    );
  });

  it("treats an empty string as removal", () => {
    assert.equal(applyUrlUpdates("q=old", { q: "" }), "");
  });
});

describe("place", () => {
  it("reads place when no shop is selected", () => {
    const state = parseMapUrlState(
      new URLSearchParams("place=coop"),
      TEST_SLUGS,
    );
    assert.equal(state.place, "coop");
    assert.equal(state.shop, null);
  });

  it("lets shop win when both are present, and ignores blanks", () => {
    const both = parseMapUrlState(
      new URLSearchParams("place=coop&shop=abc"),
      TEST_SLUGS,
    );
    assert.equal(both.shop, "abc");
    assert.equal(both.place, null);
    const blank = parseMapUrlState(
      new URLSearchParams("place=%20&shop="),
      TEST_SLUGS,
    );
    assert.equal(blank.place, null);
    assert.equal(blank.shop, null);
  });

  it("selecting one clears the other", () => {
    assert.equal(
      applyUrlUpdates("shop=abc&q=x", selectionUpdates({ place: "coop" })),
      "q=x&place=coop",
    );
    assert.equal(
      applyUrlUpdates("place=coop&q=x", selectionUpdates({ shop: "abc" })),
      "q=x&shop=abc",
    );
    assert.equal(
      applyUrlUpdates("place=coop", selectionUpdates({ place: null })),
      "",
    );
  });

  it("survives clearing filters", () => {
    assert.equal(
      applyUrlUpdates("q=x&place=coop", clearFilterUpdates()),
      "place=coop",
    );
  });
});

describe("clearFilterUpdates", () => {
  it("removes every filter but keeps the selection, camera, views and unknown params", () => {
    assert.equal(
      applyUrlUpdates(
        "q=x&attributes=a&how=ships&visit=1&sectors=food-land&collab=1&offers=referrals" +
          "&needs=storage-space&category=Candles&shop=abc&lng=-83.05&lat=42.35&zoom=12" +
          "&layer=zip&online=panel&areas=1&view=themes&links=4&panel=online&other=1",
        clearFilterUpdates(),
      ),
      "shop=abc&lng=-83.05&lat=42.35&zoom=12&layer=zip&online=panel&areas=1&view=themes&links=4&panel=online&other=1",
    );
  });
});

describe("view", () => {
  const view = (qs: string) =>
    parseMapUrlState(new URLSearchParams(qs), TEST_SLUGS).view;

  it("reads themes and shipping, and anything else as the map", () => {
    assert.equal(parseMapView("themes"), "themes");
    assert.equal(parseMapView("shipping"), "shipping");
    assert.equal(parseMapView("geo"), "geo");
    assert.equal(parseMapView("Themes"), "geo");
    assert.equal(parseMapView("coverage"), "geo");
    assert.equal(parseMapView(""), "geo");
    assert.equal(parseMapView(null), "geo");
  });

  it("reads a legacy online=coverage link as shipping", () => {
    assert.equal(view("online=coverage"), "shipping");
    assert.equal(view("online=panel"), "geo");
    assert.equal(view("online=pins"), "geo");
    assert.equal(view("online=COVERAGE"), "geo");
  });

  it("prefers view over a legacy online", () => {
    assert.equal(view("view=themes&online=coverage"), "themes");
    assert.equal(view("view=geo&online=coverage"), "geo");
  });

  it("drops the param for the default, and the legacy online always", () => {
    assert.equal(applyUrlUpdates("view=themes", viewUpdates("geo")), "");
    assert.equal(applyUrlUpdates("", viewUpdates("themes")), "view=themes");
    assert.equal(
      applyUrlUpdates("online=coverage&q=x", viewUpdates("shipping")),
      "q=x&view=shipping",
    );
    assert.equal(applyUrlUpdates("online=panel", viewUpdates("geo")), "");
  });
});

describe("panel", () => {
  it("reads online and treats anything else as no panel", () => {
    assert.equal(parseMapPanel("online"), "online");
    for (const bad of ["Online", "offline", "", " online", null, undefined])
      assert.equal(parseMapPanel(bad), null);
  });

  it("is not a filter, and survives Clear filters", () => {
    assert.equal(
      applyUrlUpdates("how=online&panel=online", clearFilterUpdates()),
      "panel=online",
    );
  });

  it("opens and closes without touching other params", () => {
    assert.equal(
      applyUrlUpdates("q=x", panelUpdates("online")),
      "q=x&panel=online",
    );
    assert.equal(
      applyUrlUpdates("panel=online&q=x", panelUpdates(null)),
      "q=x",
    );
  });
});

describe("links", () => {
  it("reads 1 to 4 and defaults to 1 otherwise", () => {
    for (const n of [1, 2, 3, 4])
      assert.equal(parseMinLinkStrength(String(n)), n);
    for (const bad of [
      "0",
      "5",
      "-1",
      "2.5",
      "abc",
      "",
      "1e1",
      null,
      undefined,
    ])
      assert.equal(parseMinLinkStrength(bad), 1);
  });

  it("drops the param for the default", () => {
    assert.equal(applyUrlUpdates("links=3", minLinkStrengthUpdates(1)), "");
    assert.equal(applyUrlUpdates("", minLinkStrengthUpdates(4)), "links=4");
  });
});
