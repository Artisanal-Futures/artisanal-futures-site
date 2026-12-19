"use client";

import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "~/components/ui/empty";

const PAGE = 20;

export function NotificationList() {
  const utils = api.useUtils();
  const query = api.governance.notification.list.useInfiniteQuery(
    { limit: PAGE },
    { getNextPageParam: (last) => last.nextCursor ?? undefined },
  );
  const { data: unread = 0 } =
    api.governance.notification.unreadCount.useQuery();

  const refresh = async () => {
    await Promise.all([
      utils.governance.notification.unreadCount.invalidate(),
      utils.governance.notification.list.invalidate(),
    ]);
  };
  const markRead = api.governance.notification.markRead.useMutation({
    onSuccess: refresh,
  });
  const markAllRead = api.governance.notification.markAllRead.useMutation({
    onSuccess: async ({ count }) => {
      toast.success(
        count === 1
          ? "Marked 1 notification as read."
          : `Marked ${count} notifications as read.`,
      );
      await refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          All notifications
          {unread > 0 && (
            <span className="text-muted-foreground ml-2 text-sm font-normal">
              {unread} unread
            </span>
          )}
        </h2>
        {unread > 0 && (
          <Button
            variant="outline"
            className="min-h-11"
            disabled={markAllRead.isPending}
            onClick={() => markAllRead.mutate()}
          >
            Mark all as read
          </Button>
        )}
      </div>

      {query.isLoading ? (
        <p className="text-muted-foreground text-sm">Loading notifications…</p>
      ) : query.isError ? (
        <p className="text-destructive text-sm" role="alert">
          Notifications could not be loaded. Refresh the page to try again.
        </p>
      ) : items.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No notifications yet</EmptyTitle>
            <EmptyDescription>
              Follow a proposal, meeting or process, or take part in one, and
              updates will show up here.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((item) => (
            <li
              key={item.id}
              className={cn(
                "flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between",
                !item.read && "bg-secondary/50",
              )}
            >
              <div className="min-w-0 space-y-1">
                <p className="flex items-start gap-2 font-medium">
                  {!item.read && (
                    <span
                      className="bg-primary mt-2 size-2 shrink-0 rounded-full"
                      aria-hidden
                    />
                  )}
                  <span>
                    {!item.read && <span className="sr-only">Unread: </span>}
                    {item.title}
                  </span>
                </p>
                <p className="text-muted-foreground text-sm">{item.body}</p>
                <p className="text-muted-foreground text-xs">
                  <time dateTime={new Date(item.createdAt).toISOString()}>
                    {formatDistanceToNow(item.createdAt, { addSuffix: true })}
                  </time>
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {item.url && (
                  <Button asChild variant="outline" className="min-h-11">
                    <Link
                      href={item.url}
                      onClick={() => {
                        if (!item.read) markRead.mutate({ id: item.id });
                      }}
                    >
                      {item.ctaLabel}
                    </Link>
                  </Button>
                )}
                {!item.read && (
                  <Button
                    variant="ghost"
                    className="min-h-11"
                    onClick={() => markRead.mutate({ id: item.id })}
                  >
                    Mark as read
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {query.hasNextPage && (
        <Button
          variant="outline"
          className="min-h-11 w-full"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? "Loading…" : "Show older notifications"}
        </Button>
      )}
    </div>
  );
}
