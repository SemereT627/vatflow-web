"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronRight, House, Search } from "lucide-react";
import Link from "next/link";
import { RANGE_OPTIONS, parseRange } from "@/lib/dashboard";
import { setSidebarRail } from "@/components/sidebar-toggle";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Receipt search; submits to the Sales list (?q=). "/" focuses it from anywhere. */
export function HeaderSearch() {
  const ref = useRef<HTMLInputElement>(null);

  /** The folded sidebar has no room to type, so it unfolds first. */
  function open() {
    setSidebarRail(false);
    ref.current?.focus();
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      e.preventDefault();
      open();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Search receipts"
        title="Search"
        className="hidden h-9 flex-none items-center justify-center rounded-lg border border-line bg-surface text-ink-faint hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-strong rail:flex"
      >
        <Search className="size-4" />
      </button>
      <form action="/sales" role="search" className="relative rail:hidden">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
        <input
          ref={ref}
          name="q"
          type="search"
          aria-label="Search receipts, buyers or TIN"
          title="Search receipts, buyers or TIN"
          placeholder="Search"
          className="h-9 w-full rounded-lg border border-line bg-surface pr-9 pl-9 text-[13px] placeholder:text-ink-faint focus:border-brand-strong/60 focus:outline-none"
        />
        <kbd className="pointer-events-none absolute top-1/2 right-2.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-md border border-line font-sans text-[11px] text-ink-faint">
          /
        </kbd>
      </form>
    </>
  );
}

/** "Last 30 days" picker; only the dashboard has a range. */
export function RangeSelect() {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  if (pathname !== "/admin/dashboard") return null;

  return (
    <Select value={String(parseRange(params.get("range")))} onValueChange={(v) => router.push(`/admin/dashboard?range=${v}`)}>
      <SelectTrigger
        aria-label="Date range"
        className="h-9 w-auto gap-2 rounded-lg border-transparent bg-raised px-3 text-[13px] font-medium sm:[&>svg:last-child]:ml-2"
      >
        <CalendarDays className="hidden size-4 text-ink-soft sm:block" aria-hidden="true" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {RANGE_OPTIONS.map((d) => (
          <SelectItem key={d} value={String(d)}>
            Last {d} days
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const CRUMBS: Record<string, string[]> = {
  "/admin/dashboard": ["Dashboard", "Overview"],
  "/sales": ["Records", "Sales"],
  "/admin/products": ["Shop", "Products"],
  "/admin/stock": ["Shop", "Stock"],
  "/admin/names": ["Shop", "Item names"],
  "/admin/purchases": ["Records", "Purchases"],
  "/admin/sellers": ["Shop", "Sellers"],
  "/admin/settings": ["Shop", "Settings"],
  "/admin/reports": ["Reports", "Monthly journal"],
  "/admin/reports/tass": ["Reports", "TASS sales"],
  "/admin/reports/voided": ["Records", "Voided sales"],
  "/admin/backups": ["Shop", "Backups"],
  "/profile": ["Profile"],
};

/** Home icon, section, then the current page as a filled chip. */
export function Breadcrumb({ home }: { home: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  // Sellers have no sidebar groups, so they get the page name alone.
  const crumbs = (CRUMBS[pathname] ?? []).slice(home === "/sales" ? -1 : 0);

  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex items-center gap-2 text-[13px] text-ink-soft">
        <li>
          <Link
            href={home}
            aria-label="Home"
            // Already there: a click would only reload the page.
            onNavigate={(e) => {
              if (pathname === home && params.size === 0) e.preventDefault();
            }}
            className="flex size-7 items-center justify-center rounded-md hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-strong"
          >
            <House className="size-4" />
          </Link>
        </li>
        {crumbs.map((c, i) => (
          <li key={c} className={`min-w-0 items-center gap-2 ${i === crumbs.length - 1 ? "flex" : "hidden sm:flex"}`}>
            <ChevronRight className="size-3.5 flex-none text-ink-faint" aria-hidden="true" />
            {i === crumbs.length - 1 ? (
              <span aria-current="page" className="truncate rounded-md bg-raised px-2 py-1 font-medium text-foreground">
                {c}
              </span>
            ) : (
              <span className="truncate">{c}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
