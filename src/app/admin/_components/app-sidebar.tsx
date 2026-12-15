/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  IconAddressBook,
  IconBallpen,
  IconBuildingBank,
  IconCalendar,
  IconCategory,
  IconCode,
  IconDashboard,
  IconDatabase,
  IconFileSpreadsheet,
  IconFileText,
  IconFlag,
  IconFolder,
  IconGlobe,
  IconHeartHandshake,
  IconHelp,
  IconHistory,
  IconListDetails,
  IconMapPin,
  IconMessageCircle,
  IconNotebook,
  IconPackage,
  IconProgressCheck,
  IconRecycle,
  IconRefresh,
  IconSeo,
  IconShoppingCart,
  IconSparkles,
  IconUserCheck,
  IconUserPlus,
  IconUsers,
  IconUserX,
} from "@tabler/icons-react";

import type { Session } from "~/server/better-auth/config";
import { env } from "~/env";
import { UPCY_ADMIN_URL } from "~/lib/upcy";
import { api } from "~/trpc/react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "~/components/ui/sidebar";
import { NavMain } from "~/app/admin/_components/nav-main";
import { NavSecondary } from "~/app/admin/_components/nav-secondary";
import { NavUser } from "~/app/admin/_components/nav-user";

type NavItem = {
  title: string;
  url: string;
  icon: React.ComponentType<any>;
  badge?: number;
};

const getGovernanceNav = (
  session: Session | null,
  moderationPendingCount = 0,
): NavItem[] => {
  const role = session?.user.role;
  if (role !== "ADMIN" && role !== "MANAGER") return [];
  return [
    {
      title: "Governance",
      url: "/admin/governance",
      icon: IconBuildingBank,
    },
    ...(role === "ADMIN"
      ? [
          {
            title: "Processes",
            url: "/admin/governance/processes",
            icon: IconListDetails,
          },
        ]
      : []),
    {
      title: "Proposals",
      url: "/admin/governance/proposals",
      icon: IconFileText,
    },
    ...(role === "ADMIN"
      ? [
          {
            title: "Meetings",
            url: "/admin/governance/meetings",
            icon: IconCalendar,
          },
        ]
      : []),
    {
      title: "Check-in",
      url: "/admin/governance/check-in",
      icon: IconUserCheck,
    },
    {
      title: "Implementation",
      url: "/admin/governance/implementation",
      icon: IconProgressCheck,
    },
    {
      title: "Member votes",
      url: "/admin/governance/ratifications",
      icon: IconBallpen,
    },
    {
      title: "Moderation",
      url: "/admin/governance/moderation",
      icon: IconFlag,
      badge: moderationPendingCount,
    },
    {
      title: "Blocked members",
      url: "/admin/governance/members",
      icon: IconUserX,
    },
    {
      title: "Activity",
      url: "/admin/governance/activity",
      icon: IconHistory,
    },
  ];
};

const getNavData = (
  session: Session | null,
  pendingSyncCount = 0,
  moderationPendingCount = 0,
) => {
  const isAdmin = session?.user.role === "ADMIN";
  const navGovernance = getGovernanceNav(session, moderationPendingCount);

  // Managers only work on governance; every other admin page rejects them.
  if (session?.user.role === "MANAGER") {
    return {
      navMain: [] as NavItem[],
      navGovernance,
      navPlatformAdmin: [] as NavItem[],
      navSecondary: [
        {
          title: "Get Help",
          url: env.NEXT_PUBLIC_HELP_DOCS_URL ?? "#!",
          icon: IconHelp,
        },
      ],
    };
  }

  const navMain: {
    title: string;
    url: string;
    icon: React.ComponentType<any>;
    badge?: number;
  }[] = [
    {
      title: "Dashboard",
      url: "/admin/dashboard",
      icon: IconDashboard,
    },

    {
      title: "Products",
      url: "/admin/products",
      icon: IconPackage,
    },
    {
      // Artisans see this too — scoped to their own shops by the router.
      title: "Product Sync",
      url: "/admin/products/sync",
      icon: IconRefresh,
      badge: pendingSyncCount,
    },
    {
      title: "Services",
      url: "/admin/services",
      icon: IconHeartHandshake,
    },
    {
      title: "Events",
      url: "/admin/events",
      icon: IconCalendar,
    },
    {
      title: "Website",
      url: "/admin/website",
      icon: IconGlobe,
    },
    // Artisans get "My Shop" here; admins get the same /admin/shops route as
    // "Shops" in the platform-admin group below. Listing it in both arrays
    // rendered the link twice and lit both entries up at once, so an admin only
    // ever sees the platform-admin one.
    ...(isAdmin
      ? []
      : [
          {
            title: "My Shop",
            url: "/admin/shops",
            icon: IconShoppingCart,
          },
        ]),
  ];

  const navPlatformAdmin:
    | {
        title: string;
        url: string;
        icon: React.ComponentType<any>;
        badge?: number;
      }[]
    | [] = isAdmin
    ? [
        {
          title: "Shops",
          url: "/admin/shops",
          icon: IconShoppingCart,
        },
        {
          title: "Artisan Directory",
          url: "/admin/directory",
          icon: IconAddressBook,
        },
        {
          title: "Categories",
          url: "/admin/categories",
          icon: IconFolder,
        },
        {
          title: "Sectors",
          url: "/admin/sectors",
          icon: IconCategory,
        },
        {
          title: "Map connections",
          url: "/admin/map-connections",
          icon: IconMapPin,
        },
        {
          title: "SEO",
          url: "/admin/seo",
          icon: IconSeo,
        },
        {
          title: "CSV Import",
          url: "/admin/csv-import",
          icon: IconFileSpreadsheet,
        },
        {
          title: "Website Provisions",
          url: "/admin/website-provisions",
          icon: IconCode,
        },
        {
          title: "Surveys",
          url: "/admin/surveys",
          icon: IconNotebook,
        },
        {
          title: "Guest Surveys",
          url: "/admin/guest-surveys",
          icon: IconMessageCircle,
        },

        {
          title: "Upcycling",
          url: "/admin/upcycling",
          icon: IconRecycle,
        },
        {
          title: "UPCY Admin",
          url: UPCY_ADMIN_URL,
          icon: IconSparkles,
        },

        {
          title: "Users",
          url: "/admin/users",
          icon: IconUsers,
        },
        {
          title: "Invites",
          url: "/admin/invites",
          icon: IconUserPlus,
        },
        {
          title: "Fork Import",
          url: "/admin/fork-import",
          icon: IconDatabase,
        },
      ]
    : [];

  return {
    navMain,
    navGovernance,
    navPlatformAdmin,
    navSecondary: [
      {
        title: "Get Help",
        url: env.NEXT_PUBLIC_HELP_DOCS_URL ?? "#!",
        icon: IconHelp,
      },
    ],
  };
};

type AppSidebarProps = React.ComponentProps<typeof Sidebar> & {
  session?: Session | null;
};

export function AppSidebar({
  session,

  ...props
}: AppSidebarProps) {
  // Badge for the Product Sync entry. The count is scoped server-side — admins
  // see every shop's pending runs, artisans only their own. A stale count is
  // harmless, so this refetches on a slow interval rather than on every render.
  const role = session?.user.role;
  const { data: pendingSyncCount } = api.productSync.pendingCount.useQuery(
    undefined,
    {
      enabled: role === "ADMIN" || role === "ARTISAN",
      refetchInterval: 5 * 60 * 1000,
      staleTime: 60 * 1000,
    },
  );
  const { data: moderationPendingCount } =
    api.governance.moderation.pendingCount.useQuery(undefined, {
      enabled: role === "ADMIN" || role === "MANAGER",
      refetchInterval: 5 * 60 * 1000,
      staleTime: 60 * 1000,
    });
  const navData = getNavData(
    session ?? null,
    pendingSyncCount ?? 0,
    moderationPendingCount ?? 0,
  );

  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              className="h-20 w-full data-[slot=sidebar-menu-button]:p-1.5!"
            >
              <Link href="/" className="relative aspect-video w-full">
                <Image
                  src={"/logos/logo.png"}
                  alt="Artisanal Futures logo"
                  fill
                  className="object-contain dark:hidden"
                />
                <Image
                  src={"/logos/logo-dark.png"}
                  alt="Artisanal Futures logo"
                  fill
                  className="hidden object-contain dark:block"
                />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {navData.navMain.length > 0 && <NavMain items={navData.navMain} />}
        {navData.navGovernance.length > 0 && (
          <NavMain items={navData.navGovernance} />
        )}
        {navData.navPlatformAdmin.length > 0 && (
          <NavMain items={navData.navPlatformAdmin} />
        )}
        <NavSecondary items={navData.navSecondary} className="mt-auto" />
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
    </Sidebar>
  );
}
