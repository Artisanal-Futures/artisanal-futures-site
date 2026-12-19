"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import type {
  FilterState,
  ProposalFilters as Filters,
} from "~/lib/governance/filters";
import type { ProposalSort } from "~/lib/governance/ordering";
import {
  DEFAULT_FILTER_STATES,
  FILTER_STATES,
  serializeFilters,
} from "~/lib/governance/filters";
import { sortLabel } from "~/lib/governance/ordering";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { NativeSelect, NativeSelectOption } from "~/components/ui/native-select";

const STATE_LABELS: Record<FilterState, string> = {
  not_answered: "Not answered",
  evaluating: "Evaluating",
  accepted: "Accepted",
  rejected: "Rejected",
};

function useNavigate(filters: Filters) {
  const router = useRouter();
  const pathname = usePathname();
  return (patch: Partial<Filters>) => {
    const next = { ...filters, ...patch, page: undefined };
    const query = serializeFilters(next);
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };
}

type Props = {
  filters: Filters;
  categories: { id: string; name: string }[];
  signedIn: boolean;
  showTypeFilter?: boolean;
};

const TYPE_OPTIONS = [
  [undefined, "Proposals"],
  ["amendments", "Amendments"],
  ["all", "Proposals and amendments"],
] as const;

export function ProposalFilters({
  filters,
  categories,
  signedIn,
  showTypeFilter = false,
}: Props) {
  const navigate = useNavigate(filters);
  const [q, setQ] = useState(filters.q ?? "");

  const selected = new Set<FilterState>(
    filters.state === undefined
      ? DEFAULT_FILTER_STATES
      : filters.state.length === 0
        ? FILTER_STATES
        : filters.state,
  );

  const toggleState = (state: FilterState) => {
    const next = new Set(selected);
    if (next.has(state)) next.delete(state);
    else next.add(state);
    const list = FILTER_STATES.filter((s) => next.has(s));
    const isDefault =
      list.length === DEFAULT_FILTER_STATES.length &&
      DEFAULT_FILTER_STATES.every((s) => next.has(s));
    navigate({
      state: isDefault
        ? undefined
        : list.length === 0 || list.length === FILTER_STATES.length
          ? []
          : list,
    });
  };

  return (
    <div className="space-y-6">
      <form
        role="search"
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          navigate({ q: q.trim() || undefined });
        }}
      >
        <Label htmlFor="proposal-search" className="text-base">
          Search
        </Label>
        <div className="flex gap-2">
          <Input
            id="proposal-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-11"
            maxLength={100}
          />
          <Button type="submit" variant="outline" className="h-11">
            Search
          </Button>
        </div>
      </form>

      <fieldset className="space-y-1">
        <legend className="mb-1 text-base font-medium">State</legend>
        {FILTER_STATES.map((state) => (
          <label
            key={state}
            className="flex min-h-11 cursor-pointer items-center gap-3"
          >
            <input
              type="checkbox"
              className="accent-primary size-5"
              checked={selected.has(state)}
              onChange={() => toggleState(state)}
            />
            {STATE_LABELS[state]}
          </label>
        ))}
      </fieldset>

      {showTypeFilter && (
        <fieldset className="space-y-1">
          <legend className="mb-1 text-base font-medium">Type</legend>
          {TYPE_OPTIONS.map(([value, label]) => (
            <label
              key={label}
              className="flex min-h-11 cursor-pointer items-center gap-3"
            >
              <input
                type="radio"
                name="type"
                className="accent-primary size-5"
                checked={(filters.type === "proposals" ? undefined : filters.type) === value}
                onChange={() => navigate({ type: value })}
              />
              {label}
            </label>
          ))}
        </fieldset>
      )}

      {categories.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="proposal-category" className="text-base">
            Category
          </Label>
          <NativeSelect
            id="proposal-category"
            value={filters.category ?? ""}
            onChange={(e) => navigate({ category: e.target.value || undefined })}
            className="h-11 min-w-56"
          >
            <NativeSelectOption value="">All categories</NativeSelectOption>
            {categories.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      )}

      {signedIn && (
        <fieldset className="space-y-1">
          <legend className="mb-1 text-base font-medium">Show</legend>
          {(
            [
              [undefined, "All proposals"],
              ["my_proposals", "My proposals"],
              ["supported", "Proposals I support"],
            ] as const
          ).map(([value, label]) => (
            <label
              key={label}
              className="flex min-h-11 cursor-pointer items-center gap-3"
            >
              <input
                type="radio"
                name="mine"
                className="accent-primary size-5"
                checked={filters.mine === value}
                onChange={() => navigate({ mine: value })}
              />
              {label}
            </label>
          ))}
        </fieldset>
      )}

      <Button
        type="button"
        variant="link"
        className="h-11 px-0"
        onClick={() => navigate({ withdrawn: filters.withdrawn ? undefined : true })}
      >
        {filters.withdrawn
          ? "Back to active proposals"
          : "See withdrawn proposals"}
      </Button>
    </div>
  );
}

export function SortSelect({
  filters,
  sort,
  sorts,
}: {
  filters: Filters;
  sort: ProposalSort;
  sorts: ProposalSort[];
}) {
  const navigate = useNavigate(filters);
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="proposal-sort" className="text-sm">
        Sort by
      </Label>
      <NativeSelect
        id="proposal-sort"
        value={sort}
        onChange={(e) => navigate({ order: e.target.value as ProposalSort })}
        className="h-11 min-w-44"
      >
        {sorts.map((s) => (
          <NativeSelectOption key={s} value={s}>
            {sortLabel(s)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}
