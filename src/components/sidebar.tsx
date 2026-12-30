import type { ReactNode } from "react";
import Image from "next/image";
import { Archive, ArrowUpRight, Ban, ChevronRight, FileText, House, Landmark, Package, ShoppingCart, SlidersHorizontal, SpellCheck, TrendingUp, Users, Warehouse } from "lucide-react";
import { getCurrentProfile } from "@/lib/session";
import { pendingReviewCount } from "@/lib/review";
import { NavRows, type NavGroup } from "@/components/nav-links";
import { navRowClass } from "@/components/nav-row";
import { HeaderSearch } from "@/components/header-controls";
import { UserMenu } from "@/components/user-menu";
import { MobileNav } from "@/components/mobile-nav";
import { isOwner } from "@/lib/owner";

/**
 * Desktop: logo, search, page links in collapsible groups, and the
 * shop card (account menu) pinned at the bottom; folds to an icon rail.
 * Mobile: the drawer menu.
 */
export async function Sidebar() {
  const session = await getCurrentProfile();
  if (!session) return null;

  const isAdmin = session.profile.role === "admin";
  const pending = isAdmin ? await pendingReviewCount(session.shop.id) : 0;

  const groups: NavGroup[] = isAdmin
    ? [
        { label: null, items: [{ href: "/admin/dashboard", label: "Dashboard", icon: <House /> }] },
        {
          label: "Records",
          items: [
            { href: "/sales", label: "Sales", icon: <TrendingUp />, badge: pending },
            { href: "/admin/purchases", label: "Purchases", icon: <ShoppingCart /> },
            { href: "/admin/reports/voided", label: "Voided sales", icon: <Ban /> },
          ],
        },
        {
          label: "Reports",
          items: [
            { href: "/admin/reports", label: "Monthly journal", icon: <FileText />, exact: true },
            { href: "/admin/reports/tass", label: "TASS sales", icon: <Landmark /> },
          ],
        },
        {
          label: "Shop",
          items: [
            { href: "/admin/products", label: "Products", icon: <Package /> },
            { href: "/admin/stock", label: "Stock", icon: <Warehouse /> },
            { href: "/admin/names", label: "Item names", icon: <SpellCheck /> },
            { href: "/admin/sellers", label: "Sellers", icon: <Users /> },
            { href: "/admin/settings", label: "Settings", icon: <SlidersHorizontal /> },
            ...(isOwner(session.email) ? [{ href: "/admin/backups", label: "Backups", icon: <Archive /> }] : []),
          ],
        },
      ]
    : [{ label: null, items: [{ href: "/sales", label: "Sales", icon: <TrendingUp /> }] }];

  return (
    <>
      <MobileNav groups={groups} fullName={session.profile.full_name} role={session.profile.role} />

      <aside className="hidden w-60 flex-none transition-[width] duration-200 motion-reduce:transition-none rail:w-[62px] rail:overflow-x-hidden flex-col gap-4 overflow-y-auto p-3 md:sticky md:top-0 md:flex md:h-screen">
        <div className="flex h-14 flex-none items-center gap-2.5 px-[3px]">
          <span className="relative size-8 flex-none">
            <Image src="/brand/logo-weave.png" alt="VatFlow" fill sizes="32px" className="object-contain" />
          </span>
          <span aria-hidden="true" className="font-heading text-base font-medium leading-none rail:hidden">
            VatFlow
          </span>
        </div>
        <HeaderSearch />
        <nav aria-label="Main" className="-m-3 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3 rail:overflow-x-hidden">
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
                title="Kiln"
                className={`${navRowClass} border-transparent text-ink-soft hover:bg-surface hover:text-foreground`}
              >
                <span className="relative size-4 flex-none">
                  <Image src="/brand/kiln-mark.png" alt="" fill sizes="16px" className="object-contain" />
                </span>
                <span className="rail:sr-only">Kiln</span>
                <ArrowUpRight className="ml-auto text-ink-faint rail:hidden" />
              </a>
            </Group>
          )}
        </nav>
        <UserMenu
          shopName={session.shop.business_name}
          fullName={session.profile.full_name}
          role={session.profile.role}
          email={session.email}
        />
      </aside>
    </>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details open className="group/nav">
      <summary title={label} className="mb-0.5 flex h-8 cursor-pointer list-none items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-ink-faint hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-strong [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 transition-transform group-open/nav:rotate-90" aria-hidden="true" />
        <span className="rail:sr-only">{label}</span>
      </summary>
      {children}
    </details>
  );
}
