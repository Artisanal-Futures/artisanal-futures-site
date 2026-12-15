import type { Prisma } from "generated/prisma";
import { z } from "zod";

import { PROPOSAL_SORTS } from "./ordering";

export const FILTER_STATES = [
  "not_answered",
  "evaluating",
  "accepted",
  "rejected",
] as const;
export type FilterState = (typeof FILTER_STATES)[number];

/** Rejected proposals are hidden unless asked for, as in Decidim. */
export const DEFAULT_FILTER_STATES: FilterState[] = [
  "not_answered",
  "evaluating",
  "accepted",
];

/** URL value for "every state", since an empty list cannot be expressed. */
export const ANY_STATE = "any";

export const MINE_FILTERS = ["my_proposals", "supported"] as const;
export const TYPE_FILTERS = ["proposals", "amendments", "all"] as const;

export const proposalFiltersSchema = z.object({
  process: z.string().trim().min(1).max(80).optional(),
  /** Undefined means the default states; an empty list means every state. */
  state: z.array(z.enum(FILTER_STATES)).optional(),
  category: z.string().min(1).max(40).optional(),
  mine: z.enum(MINE_FILTERS).optional(),
  type: z.enum(TYPE_FILTERS).optional(),
  withdrawn: z.boolean().optional(),
  q: z.string().trim().min(1).max(100).optional(),
  order: z.enum(PROPOSAL_SORTS).optional(),
  seed: z.number().int().min(1).max(1_000_000).optional(),
  page: z.number().int().min(1).max(10_000).optional(),
});
export type ProposalFilters = z.infer<typeof proposalFiltersSchema>;

type RawParams = Record<string, string | string[] | undefined>;

const firstValue = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

function pick<T>(schema: z.ZodType<T>, value: unknown): T | undefined {
  const result = schema.safeParse(value);
  return result.success ? result.data : undefined;
}

/** Lenient parse of URL search params: invalid values are dropped, not thrown. */
export function parseProposalFilters(raw: RawParams): ProposalFilters {
  const shape = proposalFiltersSchema.shape;

  let state: FilterState[] | undefined;
  const rawState = raw.state;
  if (rawState !== undefined) {
    const values = Array.isArray(rawState) ? rawState : [rawState];
    state = values.includes(ANY_STATE)
      ? []
      : values.filter((v): v is FilterState =>
          (FILTER_STATES as readonly string[]).includes(v),
        );
    if (!values.includes(ANY_STATE) && state.length === 0) state = undefined;
  }

  const toInt = (value: string | undefined) =>
    value === undefined ? undefined : Number.parseInt(value, 10);

  return {
    process: pick(shape.process, firstValue(raw.process)),
    state,
    category: pick(shape.category, firstValue(raw.category)),
    mine: pick(shape.mine, firstValue(raw.mine)),
    type: pick(shape.type, firstValue(raw.type)),
    withdrawn: firstValue(raw.withdrawn) === "1" ? true : undefined,
    q: pick(shape.q, firstValue(raw.q)),
    order: pick(shape.order, firstValue(raw.order)),
    seed: pick(shape.seed, toInt(firstValue(raw.seed))),
    page: pick(shape.page, toInt(firstValue(raw.page))),
  };
}

/** URL query string for a filter set, leaving out empty values. */
export function serializeFilters(filters: ProposalFilters): string {
  const params = new URLSearchParams();
  if (filters.process) params.set("process", filters.process);
  if (filters.state) {
    if (filters.state.length === 0) params.append("state", ANY_STATE);
    for (const s of filters.state) params.append("state", s);
  }
  if (filters.category) params.set("category", filters.category);
  if (filters.mine) params.set("mine", filters.mine);
  if (filters.type) params.set("type", filters.type);
  if (filters.withdrawn) params.set("withdrawn", "1");
  if (filters.q) params.set("q", filters.q);
  if (filters.order) params.set("order", filters.order);
  if (filters.seed) params.set("seed", String(filters.seed));
  if (filters.page && filters.page > 1) params.set("page", String(filters.page));
  return params.toString();
}

const STATE_TO_DB = {
  not_answered: "NOT_ANSWERED",
  evaluating: "EVALUATING",
  accepted: "ACCEPTED",
  rejected: "REJECTED",
} as const;

/**
 * The filter part of the proposal query. Visibility (published, not hidden,
 * amendment visibility) is added separately by the server.
 */
export function toProposalWhere(
  filters: ProposalFilters,
  viewerId: string | null,
): Prisma.GovernanceProposalWhereInput {
  const and: Prisma.GovernanceProposalWhereInput[] = [];

  and.push({ withdrawnAt: filters.withdrawn ? { not: null } : null });

  const states = filters.state ?? DEFAULT_FILTER_STATES;
  if (states.length > 0 && states.length < FILTER_STATES.length) {
    and.push({ state: { in: states.map((s) => STATE_TO_DB[s]) } });
  }

  const type = filters.type ?? "proposals";
  if (type === "proposals") and.push({ isEmendation: false });
  if (type === "amendments") and.push({ isEmendation: true });

  if (filters.category) and.push({ categoryId: filters.category });

  if (filters.mine && viewerId) {
    and.push(
      filters.mine === "my_proposals"
        ? { authorId: viewerId }
        : { supports: { some: { userId: viewerId } } },
    );
  }

  if (filters.q) {
    and.push({
      OR: [
        { title: { contains: filters.q, mode: "insensitive" } },
        { body: { contains: filters.q, mode: "insensitive" } },
      ],
    });
  }

  return { AND: and };
}
