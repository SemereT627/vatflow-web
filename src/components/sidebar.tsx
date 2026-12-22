import type { ReactNode } from "react";
import Image from "next/image";
import { ArrowUpRight, ChevronRight, Folder, House, Package, SlidersHorizontal, TrendingUp, Users } from "lucide-react";
import { getCurrentProfile } from "@/lib/session";
import { pendingReviewCount } from "@/lib/review";
import { NavRows, type NavGroup } from "@/components/nav-links";
import { navRowClass } from "@/components/nav-row";
import { HeaderSearch } from "@/components/header-controls";
import { UserMenu } from "@/components/user-menu";
import { MobileNav } from "@/components/mobile-nav";
import { isOwner } from "@/lib/owner";

/**
 * Desktop: shop card (account menu), search, page links, then collapsible
 * Reports and Apps groups. Mobile: the drawer menu.
 */
export async function Sidebar() {
  const session = await getCurrentProfile();
  if (!session) return null;

  const isAdmin = session.profile.role === "admin";
  const pending = isAdmin ? await pendingReviewCount(session.shop.id) : 0;

  const groups: NavGroup[] = isAdmin
    ? [
        {
          label: null,
          items: [
            { href: "/admin/dashboard", label: "Dashboard", icon: <House /> },
            { href: "/sales", label: "Sales", icon: <TrendingUp />, badge: pending },
            { href: "/admin/products", label: "Products", icon: <Package /> },
            { href: "/admin/sellers", label: "Sellers", icon: <Users /> },
            { href: "/admin/settings", label: "Settings", icon: <SlidersHorizontal /> },
          ],
        },
        {
          label: "Reports",
          items: [
            { href: "/admin/reports", label: "Monthly journal", icon: <Folder />, exact: true },
            { href: "/admin/reports/voided", label: "Voided sales", icon: <Folder /> },
            ...(isOwner(session.email) ? [{ href: "/admin/backups", label: "Backups", icon: <Folder /> }] : []),
          ],
        },
      ]
    : [{ label: null, items: [{ href: "/sales", label: "Sales", icon: <TrendingUp /> }] }];

  return (
    <>
      <MobileNav groups={groups} fullName={session.profile.full_name} role={session.profile.role} />

      <aside className="hidden w-60 flex-none flex-col gap-4 overflow-y-auto border-r border-line bg-background p-3 md:sticky md:top-0 md:flex md:h-screen">
        <UserMenu
          shopName={session.shop.business_name}
          fullName={session.profile.full_name}
          role={session.profile.role}
          email={session.email}
        />
        <HeaderSearch />
        <nav aria-label="Main" className="flex flex-col gap-4">
          {groups.map((g) =>
            g.label ? (
              <Group key={g.label} label={g.label}>
                <NavRows items={g.items} />
              </Group>
            ) : (
              <NavRows key="main" items={g.items} />
            ),
          )}
          {isAdmin && (
            <Group label="Apps">
              <a
                href="https://kiln.semere.app"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Kiln (opens in a new tab)"
                className={`${navRowClass} text-ink-soft hover:bg-surface-2/60 hover:text-foreground`}
              >
                <span className="relative size-4 flex-none">
                  <Image src="/brand/kiln-mark.png" alt="" fill sizes="16px" className="object-contain" />
                </span>
                Kiln
                <ArrowUpRight className="ml-auto text-ink-faint" />
              </a>
            </Group>
          )}
        </nav>
      </aside>
    </>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details open className="group/nav">
      <summary className="mb-0.5 flex h-8 cursor-pointer list-none items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-ink-faint hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-strong [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 transition-transform group-open/nav:rotate-90" aria-hidden="true" />
        {label}
      </summary>
      {children}
    </details>
  );
}
