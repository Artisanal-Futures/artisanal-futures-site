import type {
  ShopifyData,
  ShopifyProduct,
  SimplePressData,
  SimplePressProduct,
  SquareData,
  SquareProduct,
  SquareSpaceData,
  SquareSpaceProduct,
  WooStoreProduct,
  WordPressProduct,
} from "./types";
import type { ProductWithRelations } from "~/types/product";

import { decodeHtmlEntities } from "./decode-html-entities";

export type ProductData =
  | ShopifyData
  | SquareSpaceData
  | SimplePressData
  | SquareData
  | WordPressProduct[]
  | WooStoreProduct[];

export async function convertToProduct(
  product:
    | ShopifyProduct
    | SquareSpaceProduct
    | SimplePressProduct
    | SquareProduct
    | WordPressProduct
    | WooStoreProduct,
  shopId: string,
  siteUrl?: string,
  fallbackImageUrl?: string | null,
) {
  // Handle Shopify product
  if ("body_html" in product) {
    // "0.00" means no real price; NaN (missing price) also fails the check
    const cents = Math.round(
      parseFloat(product.variants[0]?.price ?? "") * 100,
    );
    return {
      shopProductId: product.id.toString(),
      name: product.title,
      description: removeHtmlTags(product.body_html),
      priceInCents: cents > 0 ? cents : null,
      currency: "USD", // Shopify typically uses USD
      imageUrl: product.images[0]?.src ?? fallbackImageUrl ?? null,
      productUrl: siteUrl
        ? `${siteUrl}/products/${product.handle}`
        : `/products/${product.handle}`,
      attributeTags: [],
      tags: product.tags ?? [],
      materialTags: [],
      environmentalTags: [],
      aiGeneratedTags: [],
      scrapeMethod: "SHOPIFY",
      shopId,
    };
  }

  // Handle WooCommerce Store API product (has `prices`, no `class_list`).
  if ("prices" in product) {
    const minorUnit = product.prices.currency_minor_unit ?? 2;
    const rawPrice =
      product.prices.price_range?.min_amount ?? product.prices.price ?? "";
    const minor = parseInt(rawPrice, 10);
    const cents =
      Number.isFinite(minor) && minor > 0
        ? Math.round(minor * Math.pow(10, 2 - minorUnit))
        : 0;
    return {
      shopProductId: String(product.id),
      name: decodeHtmlEntities(product.name ?? "").trim(),
      description: removeHtmlTags(
        decodeHtmlEntities(
          product.description?.trim()
            ? product.description
            : (product.short_description ?? ""),
        ),
      ),
      priceInCents: cents > 0 ? cents : null,
      currency: product.prices.currency_code ?? "USD",
      imageUrl: product.images?.[0]?.src ?? fallbackImageUrl ?? null,
      productUrl: product.permalink ?? "",
      attributeTags: [],
      tags: [],
      materialTags: [],
      environmentalTags: [],
      aiGeneratedTags: [],
      scrapeMethod: "WORDPRESS",
      shopId,
    };
  }

  // Handle WordPress product
  if ("class_list" in product) {
    const description = product.content.rendered.replace(/<[^>]*>/g, "");

    // The featured image is resolved server-side by `fetchFromStore` (which
    // injects `featured_image_url`) so we never make a CORS-bound request from
    // the browser. For manual pastes fetched with `_embed`, read the embedded
    // media instead. Falls back to the shop logo below when neither is present.
    const embedded = product._embedded?.["wp:featuredmedia"]?.[0];
    const imageUrl =
      product.featured_image_url ??
      embedded?.source_url ??
      embedded?.guid?.rendered ??
      null;

    return {
      shopProductId: product.id.toString(),
      name: decodeHtmlEntities(product.title.rendered).trim(),
      description: removeHtmlTags(description),
      priceInCents: null, // WordPress core doesn't include price
      currency: null,
      imageUrl: imageUrl ?? fallbackImageUrl ?? null, // falls back to shop logo
      productUrl: product.link,
      attributeTags: [],
      tags: [], // Would need to map product_tag if needed
      materialTags: [],
      environmentalTags: [],
      aiGeneratedTags: [],
      scrapeMethod: "WORDPRESS",
      shopId,
    };
  }

  // Handle SimplePress product. Its feed has a flat shape with `price`
  // already in integer cents. Newer feeds expose a stable per-product `id` we
  // prefer as `shopProductId`; older feeds without one fall back to a slug
  // derived from the product URL.
  if ("priceFormatted" in product) {
    const slug =
      product.url
        ?.split("?")[0]
        ?.replace(/\/+$/, "")
        .split("/")
        .filter(Boolean)
        .pop() ?? product.url;
    const shopProductId =
      product.id !== undefined &&
      product.id !== null &&
      String(product.id).length > 0
        ? String(product.id)
        : slug;
    return {
      shopProductId,
      name: product.name,
      description: removeHtmlTags(product.description ?? undefined),
      priceInCents:
        typeof product.price === "number" && product.price > 0
          ? product.price
          : null,
      currency: product.currency ?? "USD",
      imageUrl: product.imageUrl ?? fallbackImageUrl ?? null,
      productUrl: product.url ?? null,
      attributeTags: [],
      tags: [],
      materialTags: [],
      environmentalTags: [],
      aiGeneratedTags: [],
      scrapeMethod: "SIMPLEPRESS",
      shopId,
    };
  }

  // Handle Square (square.site) product. Prices are nested integer cents under
  // `price.*_subunits`; images and links are already absolute URLs.
  if ("square_id" in product) {
    const priceInCents =
      product.price?.high_subunits ?? product.price?.low_subunits ?? null;
    const squareImageUrl =
      product.thumbnail?.data?.absolute_url ??
      product.images?.data?.[0]?.absolute_url ??
      fallbackImageUrl ??
      null;
    return {
      shopProductId: product.id,
      name: product.name,
      description: removeHtmlTags(product.short_description ?? undefined),
      priceInCents:
        typeof priceInCents === "number" && priceInCents > 0
          ? priceInCents
          : null,
      currency: "USD",
      imageUrl: squareImageUrl,
      productUrl: product.absolute_site_link ?? null,
      attributeTags: [],
      tags: [],
      materialTags: [],
      environmentalTags: [],
      aiGeneratedTags: [],
      scrapeMethod: "SQUARE",
      shopId,
    };
  }

  // Handle SquareSpace product

  const imageUrl =
    product.items?.[0]?.assetUrl ??
    product.assetUrl ??
    fallbackImageUrl ??
    null;
  const price = product.structuredContent?.variants?.[0]?.price;
  return {
    shopProductId: product.id,
    name: product.title,
    description: removeHtmlTags(product.body ?? product.excerpt),
    priceInCents: price && price > 0 ? price : null,
    currency: product.structuredContent?.priceMoney?.currency ?? null,
    imageUrl: imageUrl,
    productUrl: siteUrl
      ? `${siteUrl}${product.fullUrl}`
      : (product.fullUrl ?? null),
    attributeTags: [],
    tags: [],
    materialTags: [],
    environmentalTags: [],
    aiGeneratedTags: [],
    scrapeMethod: "SQUARESPACE",
    shopId,
  };
}

export async function mapProducts({
  parsedJson,
  selectedSource,
  selectedShopId,
  selectedSiteUrl,
  fallbackImageUrl,
}: {
  parsedJson: ProductData;
  selectedSource: string;
  selectedShopId: string;
  selectedSiteUrl?: string;
  /** Shop logo URL used when a product has no image of its own. */
  fallbackImageUrl?: string | null;
}) {
  let convertedProducts: Partial<ProductWithRelations>[] = [];

  if (selectedSource === "shopify") {
    const shopifyData = parsedJson as ShopifyData;
    convertedProducts = await Promise.all(
      shopifyData?.products?.map(
        async (product) =>
          (await convertToProduct(
            product,
            selectedShopId,
            selectedSiteUrl ?? undefined,
            fallbackImageUrl,
          )) as Partial<ProductWithRelations>,
      ),
    );
  } else if (selectedSource === "squarespace") {
    const squarespaceData = parsedJson as SquareSpaceData;
    convertedProducts = await Promise.all(
      squarespaceData?.items?.map(
        async (product) =>
          (await convertToProduct(
            product,
            selectedShopId,
            selectedSiteUrl ?? undefined,
            fallbackImageUrl,
          )) as Partial<ProductWithRelations>,
      ),
    );
  } else if (selectedSource === "simplepress") {
    const simplePressData = parsedJson as SimplePressData;
    convertedProducts = await Promise.all(
      simplePressData?.products?.map(
        async (product) =>
          (await convertToProduct(
            product,
            selectedShopId,
            selectedSiteUrl ?? undefined,
            fallbackImageUrl,
          )) as Partial<ProductWithRelations>,
      ),
    );
  } else if (selectedSource === "square") {
    const squareData = parsedJson as SquareData;
    convertedProducts = await Promise.all(
      squareData?.data?.map(
        async (product) =>
          (await convertToProduct(
            product,
            selectedShopId,
            selectedSiteUrl ?? undefined,
            fallbackImageUrl,
          )) as Partial<ProductWithRelations>,
      ),
    );
  } else if (selectedSource === "wordpress") {
    const wordpressData = (
      parsedJson as Array<WordPressProduct | WooStoreProduct>
    )?.filter((p) => !("prices" in p && p.type === "gift_card"));
    convertedProducts = await Promise.all(
      wordpressData?.map(
        async (product) =>
          (await convertToProduct(
            product,
            selectedShopId,
            undefined,
            fallbackImageUrl,
          )) as Partial<ProductWithRelations>,
      ),
    );
  }

  return convertedProducts as ProductWithRelations[];
}

const removeHtmlTags = (text?: string) => {
  return !!text?.trim()
    ? text?.replace(/<[^>]*>/g, "")
    : "No description available";
};
