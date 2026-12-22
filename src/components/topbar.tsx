import { Suspense } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { getCurrentProfile } from "@/lib/session";
import { pendingReviewCount } from "@/lib/review";
import { ethiopianMonthName, gregorianToEthiopian } from "@/lib/ethiopian";
import { addisTodayIso, formatGregorianDate } from "@/lib/utils";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { SidebarToggle } from "@/components/sidebar-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { Breadcrumb, RangeSelect } from "@/components/header-controls";

/** Breadcrumb on the left; today's date, range, theme, alerts and language on the right. */
export async function Topbar() {
  const session = await getCurrentProfile();
  if (!session) return null;

  const isAdmin = session.profile.role === "admin";
  const pending = isAdmin ? await pendingReviewCount(session.shop.id) : 0;
  const today = addisTodayIso();
  const ec = gregorianToEthiopian(today);

  return (
    <header className="sticky top-0 z-10 flex flex-none items-center justify-between gap-3 bg-panel/85 px-4 py-3 backdrop-blur-md md:px-8">
      {/* No Suspense: it would hydrate late, and an early click would reload the page. */}
      <div className="flex min-w-0 items-center gap-1">
        <SidebarToggle />
        <Breadcrumb home={isAdmin ? "/admin/dashboard" : "/sales"} />
      </div>
      <div className="flex flex-none items-center gap-2">
        <p className="mr-2 hidden text-xs text-ink-soft xl:block">
          {ethiopianMonthName(ec.month)} {ec.day}, {ec.year} E.C. · {formatGregorianDate(today)}
        </p>
        <Suspense>
          <RangeSelect />
        </Suspense>
        {/* Phones get it in the mobile nav bar above; this row is full there. */}
        <div className="hidden md:block">
          <ThemeToggle />
        </div>
        {isAdmin && (
          <Link
            href="/sales?review=pending"
            aria-label={pending ? `${pending} receipts pending review` : "No receipts pending review"}
            title={pending ? `${pending} receipts pending review` : "No receipts pending review"}
            className="relative flex size-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-soft transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-strong"
          >
            <Bell className="size-4" />
            {pending > 0 && <span className="absolute top-2 right-2.5 size-2 rounded-full bg-mark-orange ring-2 ring-surface" />}
          </Link>
        )}
        <div className="hidden sm:block">
          <LocaleSwitcher />
        </div>
      </div>
    </header>
  );
}
