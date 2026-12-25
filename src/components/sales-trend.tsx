"use client";

import { useState } from "react";
import { compactNumber, pctChange, signedPct, type Bar } from "@/lib/dashboard";
import { formatMoney, formatNumber } from "@/lib/utils";
import { CardHead, Pill, cardClass } from "@/components/board";

export type TrendView = {
  key: string;
  label: string;
  /** What one column covers. */
  unit: "day" | "week" | "month";
  bars: Bar[];
  /** Weekly only: each column's days, Monday first; null for days still to come. */
  days?: (Bar | null)[][];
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

const ROWS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];
const LEVELS = [22, 45, 70, 100]; // % of the text colour in a day square, quiet to strong

const best = (bars: (Bar | null)[]) => bars.reduce<Bar | null>((top, b) => (b && b.value > (top?.value ?? 0) ? b : top), null);

/** Cuts a column into 20 blocks; the fill behind stays exact, so the top block can be partly lit. */
const BLOCKS = "repeating-linear-gradient(to top, #000 0 calc(5% - 3px), transparent calc(5% - 3px) 5%)";

/** Sales before VAT per day, week or month, with each week's days mapped below it. Hover, focus or tap for figures. */
export function SalesTrend({ views, initial }: { views: TrendView[]; initial: string }) {
  const [viewKey, setViewKey] = useState(initial);
  const [active, setActive] = useState<{ column: number; day?: number } | null>(null);
  const view = views.find((v) => v.key === viewKey) ?? views[0];
  const { bars, days, unit } = view;

  const top = niceStep(Math.max(...bars.map((b) => b.value))) * 4;
  const ticks = [0, 1, 2, 3, 4].map((i) => (i * top) / 4);
  const peak = best(bars);
  const now = bars[bars.length - 1];
  // Finished columns since the first sale; the running one would drag the average down.
  const finished = bars.slice(bars.findIndex((b) => b.receipts > 0), -1);
  const average = peak && finished.length ? finished.reduce((sum, b) => sum + b.value, 0) / finished.length : null;

  const topDay = best(days?.flat() ?? [])?.value ?? 1;
  const shade = (percent: number) => `color-mix(in oklab, var(--foreground) ${percent}%, var(--surface-2))`;

  const picked = active && (active.day === undefined ? bars[active.column] : days?.[active.column][active.day]);
  const pickedBestDay = active && active.day === undefined && days ? best(days[active.column]) : null;
  const versusAverage = active && active.day === undefined && active.column < bars.length - 1 && average ? pctChange(bars[active.column].value, average) : null;

  const facts = [
    { label: `Best ${unit}`, value: peak ? `${compactNumber(peak.value)} ETB` : "None yet", note: peak?.title },
    { label: `Average ${unit}`, value: average === null ? "None yet" : `${compactNumber(average)} ETB`, note: "Without the current one" },
    { label: unit === "day" ? "Today so far" : `This ${unit} so far`, value: `${compactNumber(now.value)} ETB`, note: `${formatNumber(now.receipts)} receipt${now.receipts === 1 ? "" : "s"}` },
    { label: "Receipts", value: formatNumber(bars.reduce((sum, b) => sum + b.receipts, 0)), note: `In ${bars.length} ${unit}s` },
  ];

  return (
    <div className={`${cardClass} flex flex-1 flex-col`}>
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

        <div className="relative mt-8 flex flex-1 flex-col" onMouseLeave={() => setActive(null)}>
          <div className="relative min-h-60 flex-1">
            {ticks.map((t) => (
              <div key={t} aria-hidden="true" className="absolute inset-x-0 h-px bg-line" style={{ bottom: `${(t / top) * 100}%` }}>
                <span className="absolute bottom-0 left-0 w-9 translate-y-1/2 bg-surface text-[11px] text-ink-faint tabular-nums">
                  {compactNumber(t)}
                </span>
              </div>
            ))}
            <div className="absolute inset-y-0 right-0 left-10 flex">
              {bars.map((b, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`${b.title}: ${formatMoney(b.value)} ETB before VAT, ${b.receipts} receipts`}
                  onMouseEnter={() => setActive({ column: i })}
                  onFocus={() => setActive({ column: i })}
                  onBlur={() => setActive(null)}
                  onClick={() => setActive({ column: i })}
                  className={`relative flex h-full min-w-0 flex-1 justify-center rounded-md px-0.5 transition-opacity focus-visible:outline-2 focus-visible:outline-brand-strong ${
                    active && active.column !== i ? "opacity-45" : ""
                  }`}
                >
                  <span className="relative h-full w-full max-w-8 bg-surface-2" style={{ maskImage: BLOCKS }}>
                    {/* One full-height gradient per column, cut at the value: the same height is the same shade everywhere. */}
                    <span
                      className="absolute inset-0 bg-linear-to-t from-chart to-foreground duration-500 ease-out motion-safe:transition-[clip-path]"
                      style={{ clipPath: `inset(${100 - (b.value / top) * 100}% 0 0 0)` }}
                    />
                  </span>
                  {b === peak && (
                    <span className="absolute left-1/2 mb-1.5 -translate-x-1/2 rounded bg-surface px-1 text-[11px] font-medium tabular-nums" style={{ bottom: `${(b.value / top) * 100}%` }}>
                      {compactNumber(b.value)}
                    </span>
                  )}
                </button>
              ))}
            </div>
            {average !== null && (
              <div aria-hidden="true" className="pointer-events-none absolute right-0 left-10 border-t-[1.5px] border-dashed border-ink-soft" style={{ bottom: `${(average / top) * 100}%` }}>
                <span className="absolute right-0 bottom-1 rounded bg-surface px-1 text-[11px] text-ink-soft">Avg</span>
              </div>
            )}
          </div>

          <div className="mt-2.5 flex pl-10" aria-hidden="true">
            {bars.map((b, i) => (
              <span key={i} className={`min-w-0 flex-1 text-center text-[11px] whitespace-nowrap max-sm:even:invisible ${i === active?.column ? "text-foreground" : "text-ink-faint"}`}>
                {b.label}
              </span>
            ))}
          </div>

          {days && (
            <div className="mt-3 flex" aria-hidden="true">
              <div className="flex w-10 flex-none flex-col">
                {ROWS.map((label, d) => (
                  <span key={d} className="flex h-3.5 items-center text-[10px] text-ink-faint">
                    {label}
                  </span>
                ))}
              </div>
              {days.map((week, i) => (
                <div key={i} className={`flex min-w-0 flex-1 flex-col items-center px-0.5 transition-opacity ${active && active.column !== i ? "opacity-45" : ""}`}>
                  {week.map((day, d) => (
                    <span
                      key={d}
                      onMouseEnter={() => setActive(day ? { column: i, day: d } : null)}
                      onClick={() => setActive(day ? { column: i, day: d } : null)}
                      className="flex h-3.5 w-full items-center justify-center"
                    >
                      {day && (
                        <span
                          className={`h-[11px] w-full max-w-8 rounded-[3px] ${active?.column === i && active.day === d ? "outline-[1.5px] outline-brand-strong" : ""}`}
                          style={{ background: day.value > 0 ? shade(LEVELS[Math.ceil((day.value / topDay) * LEVELS.length) - 1]) : "var(--surface-2)" }}
                        />
                      )}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          )}
          {days && (
            <p className="mt-2 flex items-center justify-end gap-1 text-[11px] text-ink-faint" aria-hidden="true">
              <span className="mr-auto pl-10">Each block is a day</span>
              Less
              {[0, ...LEVELS].map((level) => (
                <span key={level} className="size-[11px] rounded-[3px]" style={{ background: shade(level) }} />
              ))}
              More
            </p>
          )}

          {picked && (
            <div
              className="pointer-events-none absolute -top-6 z-10 rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs whitespace-nowrap shadow-lg"
              // Hangs right of the column in the left half and left of it in the right half, so it never leaves the card.
              style={{
                left: `calc(2.5rem + (100% - 2.5rem) * ${(active.column + 0.5) / bars.length})`,
                transform: `translateX(${active.column < bars.length / 2 ? "22px" : "calc(-100% - 22px)"})`,
              }}
            >
              <p className="text-sm font-medium tabular-nums">{formatMoney(picked.value)} ETB</p>
              <p className="mt-0.5 text-ink-soft">
                {picked.title} · {formatNumber(picked.receipts)} receipt{picked.receipts === 1 ? "" : "s"}
              </p>
              {versusAverage !== null && <p className="mt-0.5 text-ink-soft">{signedPct(versusAverage)} vs average</p>}
              {pickedBestDay && (
                <p className="mt-0.5 text-ink-soft">
                  Best day: {pickedBestDay.title}, {compactNumber(pickedBestDay.value)}
                </p>
              )}
            </div>
          )}
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 lg:grid-cols-4">
          {facts.map((f) => (
            <div key={f.label} className="min-w-0">
              <dt className="text-xs text-ink-faint">{f.label}</dt>
              <dd className="mt-0.5 text-base font-medium">{f.value}</dd>
              <dd className="truncate text-[11px] text-ink-faint">{f.note}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
