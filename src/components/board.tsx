import type { ReactNode } from "react";
import { formatNumber } from "@/lib/utils";

/** Parts shared by the receipt board and the Overview: column well, card, pill, progress ring. */

const MARKERS = {
  blue: "bg-mark-blue",
  orange: "bg-mark-orange",
  violet: "bg-mark-violet",
  green: "bg-mark-green",
  red: "bg-mark-red",
  grey: "bg-ink-faint",
};
export type Marker = keyof typeof MARKERS;

export const iconButton =
  "flex size-7 items-center justify-center rounded-md text-ink-faint transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-strong";
export const footButton =
  "flex h-9 w-full flex-none items-center gap-2 rounded-lg px-2 text-[13px] font-medium transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-strong";
export const cardClass = "overflow-hidden rounded-xl border border-line bg-surface";
export const cardLinkClass =
  "transition-colors hover:border-ink-faint/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-strong";

export function Column({
  label,
  marker,
  count,
  actions,
  className = "",
  children,
}: {
  label: string;
  marker: Marker;
  count?: number;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} className={`flex min-w-0 flex-col rounded-xl bg-background p-2 ${className}`}>
      <div className="flex h-9 flex-none items-center gap-2 pb-2">
        <span className={`h-4 w-[3px] rounded-full ${MARKERS[marker]}`} aria-hidden="true" />
        <h2 className="truncate text-[13px] font-medium">{label}</h2>
        {count !== undefined && (
          <span className="rounded-[5px] bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-soft tabular-nums">
            {formatNumber(count)}
          </span>
        )}
        <div className="ml-auto flex">{actions}</div>
      </div>
      {children}
    </section>
  );
}

/** "Client: Stellar" strip on top of a card. Spans, because a card can be a button. */
export function CardHead({ label, value, children }: { label: string; value: ReactNode; children?: ReactNode }) {
  return (
    <span className="flex h-8 items-center justify-between gap-2 border-b border-line px-3 text-[11px] text-ink-faint">
      <span className="truncate">
        {label}: <span className="text-ink-soft">{value}</span>
      </span>
      {children && <span className="flex-none tabular-nums">{children}</span>}
    </span>
  );
}

const TONES = {
  grey: "bg-raised text-foreground",
  blue: "bg-info-bg text-brand-strong",
  orange: "bg-warn-bg text-warn",
  violet: "bg-violet-bg text-violet",
  green: "bg-good-bg text-good",
  red: "bg-critical-bg text-critical",
};
export type Tone = keyof typeof TONES;

export function Pill({ tone = "grey", title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  return (
    <span
      title={title}
      className={`rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums ${tone === "grey" ? "truncate" : "flex-none"} ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

/** Small progress ring; the number is always written next to it. */
export function Ring({ percent }: { percent: number }) {
  return (
    <svg viewBox="0 0 14 14" className="size-3.5 flex-none -rotate-90" aria-hidden="true">
      <circle cx="7" cy="7" r="5.5" fill="none" strokeWidth="2" className="stroke-raised" />
      <circle
        cx="7"
        cy="7"
        r="5.5"
        fill="none"
        strokeWidth="2"
        pathLength="100"
        strokeDasharray={`${Math.min(Math.max(percent, 0), 100)} 100`}
        className="stroke-ink-soft"
      />
    </svg>
  );
}
