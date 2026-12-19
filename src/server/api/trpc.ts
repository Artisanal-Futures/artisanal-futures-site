/**
 * YOU PROBABLY DON'T NEED TO EDIT THIS FILE, UNLESS:
 * 1. You want to modify request context (see Part 1).
 * 2. You want to create a new middleware or type of procedure (see Part 3).
 *
 * TL;DR - This is where all the tRPC server stuff is created and plugged in. The pieces you will
 * need to use are documented accordingly near the end.
 */

import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";

import type { GovernanceRole } from "~/lib/governance/constants";
import { env } from "~/env";
import { BLOCKED_PARTICIPATION_MESSAGE } from "~/lib/governance/blocking";
import {
  canAuthorProposals,
  canParticipate,
  isGovernanceStaff,
} from "~/lib/governance/roles";
import { toSafeErrorShape } from "~/server/api/errors";
import { auth } from "~/server/better-auth";
import { db } from "~/server/db";

/**
 * 1. CONTEXT
 *
 * This section defines the "contexts" that are available in the backend API.
 *
 * These allow you to access things when processing a request, like the database, the session, etc.
 *
 * This helper generates the "internals" for a tRPC context. The API handler and RSC clients each
 * wrap this and provides the required context.
 *
 * @see https://trpc.io/docs/server/context
 */
export const createTRPCContext = async (opts: { headers: Headers }) => {
  const session = await auth.api.getSession({
    headers: opts.headers,
  });
  return {
    db,
    session,
    ...opts,
  };
};

/**
 * 2. INITIALIZATION
 *
 * This is where the tRPC API is initialized, connecting the context and transformer. We also parse
 * ZodErrors so that you get typesafety on the frontend if your procedure fails due to validation
 * errors on the backend.
 */
const t = initTRPC.context<typeof createTRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error, path }) {
    const safeShape = toSafeErrorShape(shape, error, path);
    return {
      ...safeShape,
      data: {
        ...safeShape.data,
        zodError:
          error.cause instanceof ZodError ? error.cause.flatten() : null,
      },
    };
  },
});

/**
 * Create a server-side caller.
 *
 * @see https://trpc.io/docs/server/server-side-calls
 */
export const createCallerFactory = t.createCallerFactory;

/**
 * 3. ROUTER & PROCEDURE (THE IMPORTANT BIT)
 *
 * These are the pieces you use to build your tRPC API. You should import these a lot in the
 * "/src/server/api/routers" directory.
 */

/**
 * This is how you create new routers and sub-routers in your tRPC API.
 *
 * @see https://trpc.io/docs/router
 */
export const createTRPCRouter = t.router;

/**
 * Middleware for timing procedure execution. Timings are only logged in
 * development; there is no artificial delay.
 */
const timingMiddleware = t.middleware(async ({ next, path }) => {
  const start = Date.now();

  const result = await next();

  if (t._config.isDev) {
    const end = Date.now();
    console.log(`[TRPC] ${path} took ${end - start}ms to execute`);
  }

  return result;
});

/**
 * Public (unauthenticated) procedure
 *
 * This is the base piece you use to build new queries and mutations on your tRPC API. It does not
 * guarantee that a user querying is authorized, but you can still access user session data if they
 * are logged in.
 */
export const publicProcedure = t.procedure.use(timingMiddleware);

/**
 * Protected (authenticated) procedure
 *
 * If you want a query or mutation to ONLY be accessible to logged in users, use this. It verifies
 * the session is valid and guarantees `ctx.session.user` is not null.
 *
 * @see https://trpc.io/docs/procedures
 */
export const protectedProcedure = t.procedure
  .use(timingMiddleware)
  .use(({ ctx, next }) => {
    if (!ctx.session?.user) {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }
    return next({
      ctx: {
        // infers the `session` as non-nullable
        session: { ...ctx.session, user: ctx.session.user },
      },
    });
  });

export const adminArtisanProcedure = t.procedure
  .use(timingMiddleware)
  .use(({ ctx, next }) => {
    if (!ctx.session?.user) {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }

    const validRoles = ["ADMIN", "ARTISAN"];

    if (!validRoles.includes(ctx.session.user.role))
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "You are not authorized to perform this action.",
      });

    return next({
      ctx: {
        // infers the `session` as non-nullable
        session: { ...ctx.session, user: ctx.session.user },
      },
    });
  });

export const adminOnlyProcedure = t.procedure
  .use(timingMiddleware)
  .use(({ ctx, next }) => {
    if (!ctx.session?.user) {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }

    if (ctx.session.user.role !== "ADMIN") {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Only administrators can perform this action.",
      });
    }

    return next({
      ctx: {
        // infers the `session` as non-nullable
        session: { ...ctx.session, user: ctx.session.user },
      },
    });
  });

export const protectedDevelopmentProcedure = t.procedure
  .use(timingMiddleware)
  .use(({ ctx, next }) => {
    if (env.NODE_ENV !== "development") {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }
    if (!ctx.session?.user) {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }
    return next({
      ctx: {
        // infers the `session` as non-nullable
        session: { ...ctx.session, user: ctx.session.user },
      },
    });
  });

export const artisanProcedure = t.procedure
  .use(timingMiddleware)
  .use(async ({ ctx, next }) => {
    if (!ctx.session?.user) {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }

    if (
      ctx.session.user.role !== "ARTISAN" &&
      ctx.session.user.role !== "ADMIN"
    ) {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    // Consumers only need shop ids (see product-sync / website-provision).
    const shopsAvailable = await ctx.db.shop.findMany({
      select: { id: true },
      where:
        ctx.session.user.role === "ADMIN"
          ? {}
          : {
              ownerId: ctx.session.user.id,
            },
    });

    return next({
      ctx: {
        // infers the `session` as non-nullable
        session: { ...ctx.session, user: ctx.session.user },
        shopsAvailable,
      },
    });
  });

/**
 * Governance role gates. Each comes in two variants: the default also
 * rejects users with a governance block (`GovernanceUserBlock`), the
 * `EvenIfBlocked` variant is for the few actions a blocked user may still
 * take (delete own comment, cancel registration, withdraw, discard drafts,
 * unfollow). Those must still check their ability function.
 */
function governanceRoleGate(
  allowed: (role: GovernanceRole) => boolean,
  message: string,
  { rejectBlocked }: { rejectBlocked: boolean },
) {
  return t.middleware(async ({ ctx, next }) => {
    if (!ctx.session?.user) {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }
    if (!allowed(ctx.session.user.role as GovernanceRole)) {
      throw new TRPCError({ code: "FORBIDDEN", message });
    }
    const block = await ctx.db.governanceUserBlock.findUnique({
      where: { userId: ctx.session.user.id },
      select: { userId: true },
    });
    if (block && rejectBlocked) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: BLOCKED_PARTICIPATION_MESSAGE,
      });
    }
    return next({
      ctx: {
        session: { ...ctx.session, user: ctx.session.user },
        governanceBlocked: block !== null,
      },
    });
  });
}

const GUEST_MESSAGE =
  "Guest accounts can read governance content but not take part.";
const AUTHOR_MESSAGE = "Only artisan members can create proposals.";

/** Governance: signed in, not a GUEST, not blocked (support, endorse, follow, comment, report). */
export const participantProcedure = t.procedure
  .use(timingMiddleware)
  .use(
    governanceRoleGate(canParticipate, GUEST_MESSAGE, { rejectBlocked: true }),
  );

/** Like `participantProcedure`, but lets blocked users through. */
export const participantEvenIfBlockedProcedure = t.procedure
  .use(timingMiddleware)
  .use(
    governanceRoleGate(canParticipate, GUEST_MESSAGE, { rejectBlocked: false }),
  );

/** Governance: may create proposals and amendments (ARTISAN, ADMIN), not blocked. */
export const proposalAuthorProcedure = t.procedure.use(timingMiddleware).use(
  governanceRoleGate(canAuthorProposals, AUTHOR_MESSAGE, {
    rejectBlocked: true,
  }),
);

/** Like `proposalAuthorProcedure`, but lets blocked users through. */
export const proposalAuthorEvenIfBlockedProcedure = t.procedure
  .use(timingMiddleware)
  .use(
    governanceRoleGate(canAuthorProposals, AUTHOR_MESSAGE, {
      rejectBlocked: false,
    }),
  );

/** Governance staff: moderation and valuation (ADMIN, MANAGER). */
export const staffProcedure = t.procedure
  .use(timingMiddleware)
  .use(({ ctx, next }) => {
    if (!ctx.session?.user) {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }
    if (!isGovernanceStaff(ctx.session.user.role as GovernanceRole)) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Only governance staff can perform this action.",
      });
    }
    return next({
      ctx: { session: { ...ctx.session, user: ctx.session.user } },
    });
  });
