/* eslint-disable @typescript-eslint/no-floating-promises -- node:test `test` returns a promise by design */
import assert from "node:assert/strict";
import test from "node:test";

import type { WooStoreProduct } from "./types";

import { convertToProduct } from "./convert-to-product";
import { decodeHtmlEntities } from "./decode-html-entities";

test("decodes numeric, hex and named entities", () => {
  assert.equal(
    decodeHtmlEntities("Glove Keeper &#8211; Gold"),
    "Glove Keeper – Gold",
  );
  assert.equal(
    decodeHtmlEntities("Tom &amp; Jerry&#8217;s &#x2013; &quot;x&quot;"),
    'Tom & Jerry’s – "x"',
  );
  assert.equal(
    decodeHtmlEntities("&bogus; &#99999999999;"),
    "&bogus; &#99999999999;",
  );
});

const woo = (over: Partial<WooStoreProduct>): WooStoreProduct => ({
  id: 12,
  name: "Glove Keeper &#8211; Gold",
  slug: "glove-keeper",
  type: "simple",
  permalink: "https://x.test/p/glove-keeper",
  short_description: "",
  description: "<p>Nice &amp; shiny</p>",
  prices: {
    price: "1000",
    regular_price: "1000",
    sale_price: "1000",
    price_range: null,
    currency_code: "USD",
    currency_minor_unit: 2,
  },
  images: [{ src: "https://x.test/a.jpg" }],
  ...over,
});

test("converts WooCommerce Store API product", async () => {
  const p = await convertToProduct(woo({}), "shop1");
  assert.equal(p.shopProductId, "12");
  assert.equal(p.name, "Glove Keeper – Gold");
  assert.equal(p.priceInCents, 1000);
  assert.equal(p.currency, "USD");
  assert.equal(p.imageUrl, "https://x.test/a.jpg");
  assert.equal(p.productUrl, "https://x.test/p/glove-keeper");
  assert.equal(p.scrapeMethod, "WORDPRESS");
  assert.equal(p.description, "Nice & shiny");
});

test("Store API price edge cases", async () => {
  const range = await convertToProduct(
    woo({
      prices: {
        ...woo({}).prices,
        price: "0",
        price_range: { min_amount: "2500", max_amount: "4000" },
      },
    }),
    "s",
  );
  assert.equal(range.priceInCents, 2500);
  const zero = await convertToProduct(
    woo({ prices: { ...woo({}).prices, price: "0" } }),
    "s",
  );
  assert.equal(zero.priceInCents, null);
  const yen = await convertToProduct(
    woo({
      prices: {
        ...woo({}).prices,
        price: "1500",
        currency_code: "JPY",
        currency_minor_unit: 0,
      },
    }),
    "s",
  );
  assert.equal(yen.priceInCents, 150000);
});

test("wp/v2 names are entity-decoded", async () => {
  const p = await convertToProduct(
    {
      id: 5,
      link: "https://x.test/5",
      title: { rendered: "A &#8211; B" },
      content: { rendered: "<p>d</p>" },
      class_list: [],
    } as never,
    "s",
  );
  assert.equal(p.name, "A – B");
});
