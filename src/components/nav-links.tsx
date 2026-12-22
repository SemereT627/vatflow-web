"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { navRowClass } from "@/components/nav-row";

/** badge: count shown on the link, e.g. receipts awaiting review. exact: don't light up on sub-pages. */
export type NavLink = { href: string; label: string; icon: ReactNode; badge?: number; exact?: boolean };
/** A labelled group collapses in the sidebar and gets a heading in the mobile menu. */
export type NavGroup = { label: string | null; items: NavLink[] };

export const isActive = (pathname: string, link: NavLink) =>
  pathname === link.href || (!link.exact && pathname.startsWith(link.href + "/"));

export function NavRows({ items }: { items: NavLink[] }) {
  const pathname = usePathname();

  return (
    <ul className="space-y-0.5">
      {items.map((link) => {
        const active = isActive(pathname, link);
        return (
          <li key={link.href}>
            <Link
              href={link.href}
              title={link.label}
              aria-label={link.badge ? `${link.label} (${link.badge} pending review)` : undefined}
              aria-current={active ? "page" : undefined}
              className={`${navRowClass} ${
                active ? "border-line bg-surface text-foreground" : "border-transparent text-ink-soft hover:bg-surface hover:text-foreground"
              }`}
            >
              {link.icon}
              <span className="truncate rail:sr-only">{link.label}</span>
              {!!link.badge && (
                <span className="ml-auto rounded-full bg-warn-bg px-1.5 py-0.5 text-[10px] font-medium text-warn tabular-nums rail:absolute rail:top-1 rail:right-1 rail:size-2 rail:overflow-hidden rail:bg-mark-orange rail:p-0 rail:text-[0px]">
                  {link.badge}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
