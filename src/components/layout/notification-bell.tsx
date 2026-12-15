"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { Bell } from "lucide-react";

import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";

const REFRESH_MS = 60 * 1000;
const NOTIFICATIONS_PATH = "/governance/notifications";

function unreadLabel(count: number): string {
  if (count === 0) return "Notifications, none unread";
  return `Notifications, ${count} unread`;
}

export function useUnreadNotificationCount(enabled: boolean) {
  return api.governance.notification.unreadCount.useQuery(undefined, {
    enabled,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
    staleTime: 30 * 1000,
  });
}

/** Navbar bell with the latest governance notifications. Render only when signed in. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const utils = api.useUtils();

  const { data: unread = 0 } = useUnreadNotificationCount(true);
  const list = api.governance.notification.list.useQuery(
    { limit: 10 },
    { enabled: open },
  );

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
    onSuccess: refresh,
  });

  const items = list.data?.items ?? [];
  const badge = unread > 99 ? "99+" : String(unread);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative size-11"
          aria-label={unreadLabel(unread)}
        >
          <Bell className="size-5" aria-hidden />
          {unread > 0 && (
            <span
              aria-hidden
              className="bg-primary text-primary-foreground absolute top-1 right-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs leading-none font-semibold"
            >
              {badge}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(24rem,calc(100vw-2rem))] p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
          <h2 className="text-sm font-semibold">Notifications</h2>
          {unread > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11"
              disabled={markAllRead.isPending}
              onClick={() => markAllRead.mutate()}
            >
              Mark all as read
            </Button>
          )}
        </div>

        {list.isLoading ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">Loading…</p>
        ) : items.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            Nothing yet. Follow a proposal, meeting or process to hear about
            updates here.
          </p>
        ) : (
          <ul className="max-h-[60vh] divide-y overflow-y-auto">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={cn(
                    "hover:bg-secondary focus-visible:bg-secondary flex min-h-11 w-full flex-col gap-0.5 px-4 py-3 text-left outline-none",
                    !item.read && "bg-secondary/50",
                  )}
                  onClick={() => {
                    if (!item.read) markRead.mutate({ id: item.id });
                    setOpen(false);
                    if (item.url) router.push(item.url);
                  }}
                >
                  <span className="flex items-start gap-2">
                    {!item.read && (
                      <span
                        className="bg-primary mt-1.5 size-2 shrink-0 rounded-full"
                        aria-hidden
                      />
                    )}
                    <span className="text-foreground text-sm font-medium">
                      {!item.read && <span className="sr-only">Unread: </span>}
                      {item.title}
                    </span>
                  </span>
                  <span className="text-muted-foreground line-clamp-2 text-sm">
                    {item.body}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {formatDistanceToNow(item.createdAt, { addSuffix: true })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="border-t p-2">
          <Button
            asChild
            variant="ghost"
            className="min-h-11 w-full"
            onClick={() => setOpen(false)}
          >
            <Link href={NOTIFICATIONS_PATH}>See all and email settings</Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
