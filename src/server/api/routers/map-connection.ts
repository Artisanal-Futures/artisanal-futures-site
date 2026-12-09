import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { PrismaClient } from "../../../../generated/prisma";
import type { ShopConnectionInput } from "~/lib/validators/map-connections";
import type { PlaceGeocodeStatus } from "~/server/map-connections/build";
import {
  mapPlaceSchema,
  shopConnectionSchema,
} from "~/lib/validators/map-connections";
import {
  adminOnlyProcedure,
  createTRPCRouter,
  publicProcedure,
} from "~/server/api/trpc";
import { blankToNull } from "~/server/geocoding/approximate-location";
import { geocodePlace } from "~/server/geocoding/geocode-shop-address";
import {
  buildMapConnectionsPayload,
  findDuplicateConnection,
  normalizeWebsite,
  placeAddressChanged,
} from "~/server/map-connections/build";

const PLACE_SELECT = {
  id: true,
  name: true,
  description: true,
  website: true,
  street: true,
  city: true,
  state: true,
  zip: true,
  latitude: true,
  longitude: true,
  upcoming: true,
} as const;

const DUPLICATE_MESSAGE =
  "Those two are already connected that way. Edit the existing connection instead.";

function toTarget(input: ShopConnectionInput) {
  return input.target.type === "shop"
    ? { toShopId: input.target.shopId, toPlaceId: null }
    : { toShopId: null, toPlaceId: input.target.placeId };
}

/** Maps a foreign-key miss (deleted shop or place) to a readable error. */
function rethrowMissingTarget(error: unknown): never {
  if ((error as { code?: string } | null)?.code === "P2003") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "One of those shops or places no longer exists.",
    });
  }
  throw error;
}

function placeData(input: z.infer<typeof mapPlaceSchema>) {
  return {
    name: input.name,
    description: blankToNull(input.description),
    website: normalizeWebsite(input.website),
    street: blankToNull(input.street),
    city: blankToNull(input.city),
    state: blankToNull(input.state),
    zip: blankToNull(input.zip),
    upcoming: input.upcoming,
  };
}

/** Geocodes a place's address; a failure never blocks saving. */
async function locatePlace(data: ReturnType<typeof placeData>) {
  const result = await geocodePlace(data, data.street);
  if (result.status === "located") {
    return {
      status: result.precision as PlaceGeocodeStatus,
      coords: {
        latitude: result.lat,
        longitude: result.lng,
        geocodePrecision: result.precision,
        geocodedAt: new Date(),
      },
    };
  }
  return {
    status: result.status as PlaceGeocodeStatus,
    coords: {
      latitude: null,
      longitude: null,
      geocodePrecision: null,
      geocodedAt: new Date(),
    },
  };
}

export const mapConnectionRouter = createTRPCRouter({
  /** Public: connections between public shops, plus the places they point at. */
  getForMap: publicProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.shopConnection.findMany({
      where: {
        fromShop: { isPublic: true },
        OR: [{ toShop: { isPublic: true } }, { toPlaceId: { not: null } }],
      },
      select: {
        id: true,
        kind: true,
        note: true,
        fromShopId: true,
        toShopId: true,
        toPlaceId: true,
        fromShop: { select: { isPublic: true } },
        toShop: { select: { isPublic: true } },
        toPlace: { select: PLACE_SELECT },
      },
      orderBy: { createdAt: "asc" },
    });
    return buildMapConnectionsPayload(rows);
  }),

  listConnections: adminOnlyProcedure.query(({ ctx }) => {
    return ctx.db.shopConnection.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        fromShop: { select: { id: true, name: true } },
        toShop: { select: { id: true, name: true } },
        toPlace: { select: { id: true, name: true } },
      },
    });
  }),

  createConnection: adminOnlyProcedure
    .input(shopConnectionSchema)
    .mutation(async ({ ctx, input }) => {
      const target = toTarget(input);
      await assertNotDuplicate(ctx.db, input, target);

      const connection = await ctx.db.shopConnection
        .create({
          data: {
            fromShopId: input.fromShopId,
            ...target,
            kind: input.kind,
            note: blankToNull(input.note),
            createdById: ctx.session.user.id,
          },
        })
        .catch(rethrowMissingTarget);

      return { data: connection, message: "Connection added" };
    }),

  updateConnection: adminOnlyProcedure
    .input(shopConnectionSchema.and(z.object({ id: z.string() })))
    .mutation(async ({ ctx, input }) => {
      const target = toTarget(input);
      await assertNotDuplicate(ctx.db, input, target, input.id);

      const connection = await ctx.db.shopConnection
        .update({
          where: { id: input.id },
          data: {
            fromShopId: input.fromShopId,
            ...target,
            kind: input.kind,
            note: blankToNull(input.note),
          },
        })
        .catch(rethrowMissingTarget);

      return { data: connection, message: "Connection updated" };
    }),

  deleteConnection: adminOnlyProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.shopConnection.delete({ where: { id: input.id } });
      return { data: null, message: "Connection deleted" };
    }),

  listPlaces: adminOnlyProcedure.query(({ ctx }) => {
    return ctx.db.mapPlace.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { connections: true } } },
    });
  }),

  getPlace: adminOnlyProcedure.input(z.string()).query(({ ctx, input }) => {
    return ctx.db.mapPlace.findUnique({
      where: { id: input },
      include: { _count: { select: { connections: true } } },
    });
  }),

  createPlace: adminOnlyProcedure
    .input(mapPlaceSchema)
    .mutation(async ({ ctx, input }) => {
      const data = placeData(input);
      const { status, coords } = await locatePlace(data);

      const place = await ctx.db.mapPlace.create({
        data: { ...data, ...coords, createdById: ctx.session.user.id },
      });

      return { data: place, geocode: status, message: "Place added" };
    }),

  updatePlace: adminOnlyProcedure
    .input(mapPlaceSchema.extend({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const existing = await ctx.db.mapPlace.findUnique({
        where: { id: input.id },
        select: {
          street: true,
          city: true,
          state: true,
          zip: true,
          geocodePrecision: true,
          latitude: true,
        },
      });
      if (!existing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "That place no longer exists.",
        });
      }

      const data = placeData(input);
      const addressChanged = placeAddressChanged(existing, data);
      const located = addressChanged ? await locatePlace(data) : null;

      const place = await ctx.db.mapPlace.update({
        where: { id: input.id },
        data: { ...data, ...located?.coords },
      });

      // An unchanged address keeps its pin; report what that pin is.
      const geocode: PlaceGeocodeStatus =
        located?.status ??
        (existing.latitude === null
          ? "not_found"
          : existing.geocodePrecision === "street"
            ? "street"
            : "locality");

      return { data: place, geocode, message: "Place updated" };
    }),

  deletePlace: adminOnlyProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      // Its connections go with it (onDelete: Cascade).
      await ctx.db.mapPlace.delete({ where: { id: input.id } });
      return { data: null, message: "Place deleted" };
    }),
});

type Db = Pick<PrismaClient, "shopConnection">;

async function assertNotDuplicate(
  db: Db,
  input: ShopConnectionInput,
  target: { toShopId: string | null; toPlaceId: string | null },
  excludeId?: string,
) {
  // Rows that could clash: same kind, touching the first shop (or the target shop for two-way).
  const shopIds = [input.fromShopId, target.toShopId].filter(
    (id): id is string => id !== null,
  );
  const rows = await db.shopConnection.findMany({
    where: {
      kind: input.kind,
      OR: [{ fromShopId: { in: shopIds } }, { toShopId: { in: shopIds } }],
    },
    select: {
      id: true,
      kind: true,
      note: true,
      fromShopId: true,
      toShopId: true,
      toPlaceId: true,
    },
  });

  const duplicate = findDuplicateConnection(
    rows,
    { fromShopId: input.fromShopId, ...target, kind: input.kind },
    excludeId,
  );
  if (duplicate) {
    throw new TRPCError({ code: "CONFLICT", message: DUPLICATE_MESSAGE });
  }
}
