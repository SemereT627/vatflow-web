"use client";

import { useState } from "react";
import { compactNumber, signedPct, type Bar } from "@/lib/dashboard";
import { formatMoney, formatNumber } from "@/lib/utils";
import { CardHead, Pill, cardClass } from "@/components/board";

export type TrendView = {
  key: string;
  label: string;
  bars: Bar[];
  total: number;
  /** % change on the same number of spans before, or null with nothing to compare. */
  change: number | null;
  /** What `change` compares against, e.g. "previous 12 months". */
  against: string;
};

/** Step for 4 gridlines that clears `max`: 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 × 10ⁿ. */
function niceStep(max: number): number {
  if (max <= 0) return 1;
  const raw = max / 4;
  const exp = 10 ** Math.floor(Math.log10(raw));
  const f = raw / exp;
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => f <= n) ?? 10) * exp;
}

/** Sales before VAT per day, week or month. Hover, focus or tap a column for its figures. */
export function SalesTrend({ views, initial }: { views: TrendView[]; initial: string }) {
  const [viewKey, setViewKey] = useState(initial);
  const [active, setActive] = useState<number | null>(null);
  const view = views.find((v) => v.key === viewKey) ?? views[0];

  const top = niceStep(Math.max(...view.bars.map((b) => b.value))) * 4;
  const ticks = [0, 1, 2, 3, 4].map((i) => (i * top) / 4);
  const bar = active === null ? null : view.bars[active];

  return (
    <div className={`${cardClass} flex min-h-96 flex-1 flex-col`}>
      <CardHead label="Compared with" value={view.against} />
      <div className="flex flex-1 flex-col p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2.5">
            <span className="text-2xl font-medium tracking-tight" title={`${formatMoney(view.total)} ETB`}>
              {formatNumber(Math.round(view.total))} <span className="text-sm text-ink-soft">ETB</span>
            </span>
            {view.change !== null && <Pill tone={view.change >= 0 ? "green" : "red"}>{signedPct(view.change)}</Pill>}
          </p>
          <div role="group" aria-label="Group sales by" className="flex gap-1 rounded-lg bg-background p-1">
            {views.map((v) => (
              <button
                key={v.key}
                type="button"
                aria-pressed={v.key === view.key}
                onClick={() => {
                  setViewKey(v.key);
                  setActive(null);
                }}
                className={`h-7 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-strong ${
                  v.key === view.key ? "bg-surface-2" : "text-ink-faint hover:text-foreground"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative mt-8 min-h-48 flex-1">
          {ticks.map((t) => (
            <div key={t} aria-hidden="true" className="absolute inset-x-0 h-px bg-line" style={{ bottom: `${(t / top) * 100}%` }}>
              <span className="absolute bottom-0 left-0 w-9 translate-y-1/2 bg-surface text-[11px] text-ink-faint tabular-nums">
                {compactNumber(t)}
              </span>
            </div>
          ))}
          <div className="absolute inset-y-0 right-0 left-10 flex" onMouseLeave={() => setActive(null)}>
            {view.bars.map((b, i) => (
              <button
                key={b.title}
                type="button"
                aria-label={`${b.title}: ${formatMoney(b.value)} ETB before VAT, ${b.receipts} receipts`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(i)}
                className="flex h-full min-w-0 flex-1 items-end justify-center rounded-md px-0.5 focus-visible:outline-2 focus-visible:outline-brand-strong"
              >
                <span
                  className={`w-full max-w-5 rounded-t-[4px] bg-brand transition-opacity ${active !== null && active !== i ? "opacity-40" : ""}`}
                  style={{ height: `${(b.value / top) * 100}%`, minHeight: b.value > 0 ? 2 : 0 }}
                />
              </button>
            ))}
          </div>
          {bar && active !== null && (
            <div
              className="pointer-events-none absolute -top-6 z-10 rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs whitespace-nowrap shadow-lg"
              // Hangs right of the column in the left half and left of it in the right half, so it never leaves the card.
              style={{
                left: `calc(2.5rem + (100% - 2.5rem) * ${(active + 0.5) / view.bars.length})`,
                transform: `translateX(${active < view.bars.length / 2 ? "14px" : "calc(-100% - 14px)"})`,
              }}
            >
              <p className="text-sm font-medium tabular-nums">{formatMoney(bar.value)} ETB</p>
              <p className="mt-0.5 text-ink-soft">
                {bar.title} · {formatNumber(bar.receipts)} receipt{bar.receipts === 1 ? "" : "s"}
              </p>
            </div>
          )}
        </div>
        <div className="mt-2.5 flex pl-10" aria-hidden="true">
          {view.bars.map((b, i) => (
            <span key={b.title} className={`min-w-0 flex-1 text-center text-[11px] whitespace-nowrap max-sm:even:invisible ${i === active ? "text-foreground" : "text-ink-faint"}`}>
              {b.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
