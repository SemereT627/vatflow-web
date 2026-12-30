import Link from "next/link";
import { ArrowUpRight, CalendarDays, Download, Package, ReceiptText } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { loadSales } from "@/lib/dashboard-server";
import { loadMonthPurchases } from "@/lib/purchases-server";
import { oldestPendingSales, pendingReviewCount } from "@/lib/review";
import { ethiopianMonthName, ethiopianMonthRange, gregorianToEthiopian } from "@/lib/ethiopian";
import { addisTodayIso, formatMoney, formatNumber } from "@/lib/utils";
import { CardHead, Column, Pill, Ring, cardClass, cardLinkClass, iconButton, type Tone } from "@/components/board";
import { PendingReceipts } from "@/components/pending-receipts";
import { SalesTrend, type TrendView } from "@/components/sales-trend";
import {
  addDays,
  barsFor,
  compactNumber,
  daySpans,
  ethiopianMonthSpans,
  inSpan,
  pctChange,
  productShares,
  salesTarget,
  signedPct,
  summarize,
  weekSpans,
  type RangeDays,
} from "@/lib/dashboard";

const share = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
const etb = (value: number) => `${compactNumber(value)} ETB`;

/** Green up, red down; nothing when there is no earlier figure to compare with. */
function ChangePill({ current, previous, title }: { current: number; previous: number; title: string }) {
  const change = pctChange(current, previous);
  if (change === null) return null;
  const tone: Tone = change === 0 ? "grey" : change > 0 ? "green" : "red";
  return (
    <Pill tone={tone} title={title}>
      {signedPct(change)}
    </Pill>
  );
}

type Stat = { label: string; now: number; before: number; format: (value: number) => string; href: string };

function StatCard({ label, now, before, format, href, versus }: Stat & { versus: string }) {
  return (
    <Link href={href} className={`${cardClass} ${cardLinkClass} px-4 py-3.5`}>
      <span className="text-[13px] text-ink-soft">{label}</span>
      <span className="mt-1 flex items-center justify-between gap-2">
        <span className="truncate text-2xl font-medium tracking-tight" title={format === etb ? `${formatMoney(now)} ETB` : undefined}>
          {format(now)}
        </span>
        <ChangePill current={now} previous={before} title={versus} />
      </span>
      <span className="mt-1 block text-[11px] text-ink-faint">Previous: {format(before)}</span>
    </Link>
  );
}

/** This month's sales with its approved purchases as the target. Only a comparison: nothing recorded depends on it. */
function SalesTargetCard({ month, sales, purchases }: { month: string; sales: number; purchases: number }) {
  const target = salesTarget(sales, purchases);
  return (
    <Link href="/admin/purchases" className={`${cardClass} ${cardLinkClass} px-4 py-3.5 sm:col-span-2 xl:col-span-4`}>
      <span className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-ink-soft">Sales target, {month}</span>
        {target && <Pill tone={target.reached ? "green" : "grey"}>{target.reached ? "Target reached" : `${target.percent}%`}</Pill>}
      </span>
      {target ? (
        <>
          <span className="mt-1 block text-2xl font-medium tracking-tight tabular-nums">
            {formatMoney(sales)} <span className="text-sm font-normal text-ink-soft">of {formatMoney(purchases)} ETB</span>
          </span>
          <span className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden="true">
            <span
              className={`block h-full rounded-full ${target.reached ? "bg-mark-green" : "bg-brand"}`}
              style={{ width: `${target.percent}%` }}
            />
          </span>
          <span className="mt-2 block text-[11px] text-ink-faint">
            {target.reached
              ? target.left < 0
                ? `Sold ${formatMoney(-target.left)} ETB more than you bought.`
                : "Sold as much as you bought."
              : `${formatMoney(target.left)} ETB more to sell to match what you bought.`}{" "}
            Approved purchases, before VAT.
          </span>
        </>
      ) : (
        <span className="mt-1 block text-sm text-ink-soft">
          No approved purchases this month yet. Add them to see how your sales compare.
        </span>
      )}
    </Link>
  );
}

const meta = "flex items-center gap-1 whitespace-nowrap [&_svg]:size-3 [&_svg]:flex-none";

export async function DashboardOverview({ shopId, rangeDays }: { shopId: string; rangeDays: RangeDays }) {
  const today = addisTodayIso();
  const start = addDays(today, -(rangeDays - 1));
  const prevStart = addDays(start, -rangeDays);

  const months = ethiopianMonthSpans(today, 24); // 12 shown + the 12 before, for the year-on-year change
  const weeks = weekSpans(today, 24);
  const days = daySpans(today, 28);
  const since = [months[0].start, weeks[0].start, days[0].start, prevStart].sort()[0];

  const ec = gregorianToEthiopian(today);
  const supabase = await createClient();
  const [all, pending, { count: activeProducts }, oldestPending, purchases] = await Promise.all([
    loadSales(shopId, since),
    pendingReviewCount(shopId),
    supabase.from("products").select("id", { count: "exact", head: true }).eq("shop_id", shopId).eq("is_active", true),
    oldestPendingSales(shopId, 4),
    loadMonthPurchases(shopId, ec.year, ec.month),
  ]);

  const current = inSpan(all, start, today);
  const cur = summarize(current);
  const prev = summarize(inSpan(all, prevStart, addDays(start, -1)));
  const versus = `vs previous ${rangeDays} days`;

  const stats: Stat[] = [
    { label: "Gross sales", now: cur.gross, before: prev.gross, format: etb, href: "/sales" },
    { label: "Sales before VAT", now: cur.net, before: prev.net, format: etb, href: "/sales" },
    { label: "VAT collected", now: cur.vat, before: prev.vat, format: etb, href: "/admin/reports" },
    { label: "Receipts issued", now: cur.receipts, before: prev.receipts, format: formatNumber, href: "/sales" },
  ];

  // Each view shows the latest 12 (or 14) spans and compares their total with the same number before.
  const view = (key: string, label: string, unit: TrendView["unit"], spans: typeof months, shown: number, against: string): TrendView => {
    const bars = barsFor(all, spans);
    const shownBars = bars.slice(-shown);
    shownBars[0] = { ...shownBars[0], label: spans[spans.length - shown].fullLabel }; // first bar always names its month
    const total = shownBars.reduce((s, b) => s + b.value, 0);
    const before = bars.slice(-shown * 2, -shown).reduce((s, b) => s + b.value, 0);
    // Records that start inside the earlier period would make the change look huge.
    const comparable = all.length > 0 && all[0].sale_date <= spans[spans.length - shown * 2].end;
    return {
      key,
      label,
      unit,
      bars: shownBars,
      total,
      change: comparable ? pctChange(total, before) : null,
      against: comparable ? against : "not enough history yet",
    };
  };
  const trend = [
    view("daily", "Daily", "day", days, 14, "previous 14 days"),
    {
      ...view("weekly", "Weekly", "week", weeks, 12, "previous 12 weeks"),
      days: weeks.slice(-12).map((w) => barsFor(all, daySpans(w.end, 7)).map((day, i) => (addDays(w.start, i) <= today ? day : null))),
    },
    view("monthly", "Monthly", "month", months, 12, "previous 12 months"),
  ];

  const shares = productShares(current);

  // This Ethiopian month so far is compared with the same days of the month before
  // (Nehase stands in for Pagume, which is only 5–6 days long).
  const previousMonth = ec.month === 1 ? { year: ec.year - 1, month: 12 } : { year: ec.year, month: ec.month - 1 };
  const previousSpan = ethiopianMonthRange(previousMonth.year, previousMonth.month);
  const sameDays = summarize(
    inSpan(all, previousSpan.start, [addDays(previousSpan.start, ec.day - 1), previousSpan.end].sort()[0]),
  );
  const journal = months
    .slice(-3)
    .reverse()
    .map((m) => ({ ...m, ...summarize(inSpan(all, m.start, m.end)), days: (Date.parse(m.end) - Date.parse(m.start)) / 86_400_000 + 1 }));

  return (
    <div className="grid grid-cols-1 gap-3 px-4 pb-6 sm:grid-cols-2 md:px-8 xl:grid-cols-4">
      {stats.map((s) => (
        <StatCard key={s.label} {...s} versus={versus} />
      ))}

      <SalesTargetCard
        month={journal[0].title}
        sales={journal[0].net}
        purchases={purchases.reduce((sum, p) => sum + (p.status === "approved" ? p.amount_before_vat : 0), 0)}
      />

      <Column label="Sales before VAT" marker="violet" className="sm:col-span-2 xl:col-span-3">
        <SalesTrend views={trend} initial="weekly" />
      </Column>

      <Column label="Waiting for review" marker="orange" count={pending} className="sm:col-span-2 xl:col-span-1">
        <PendingReceipts sales={oldestPending} total={pending} />
      </Column>

      <Column
        label="Top products"
        marker="violet"
        count={cur.products}
        className="sm:col-span-2 xl:col-span-3"
        actions={
          <Link href="/admin/products" aria-label="Open products" title="Open products" className={iconButton}>
            <ArrowUpRight className="size-4" />
          </Link>
        }
      >
        {shares.length > 0 ? (
          <ul className="grid flex-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {shares.map((p, i) => (
              <li key={p.name} className={`${cardClass} flex flex-col sm:max-xl:last:odd:col-span-2`}>
                <CardHead label="Rank" value={p.name === "Other products" ? "The rest" : i + 1} />
                <div className="flex flex-1 flex-col justify-between gap-4 px-3 py-3">
                  <p className="truncate text-sm font-medium" title={p.name}>
                    {p.name}
                  </p>
                  <p className="flex items-center justify-between gap-2 text-[11px] text-ink-soft tabular-nums">
                    <span className={meta} title="Share of sales before VAT">
                      <Ring percent={share(p.value, cur.net)} />
                      {Math.round(share(p.value, cur.net))}%
                    </span>
                    <span title={`${formatMoney(p.value)} ETB before VAT`}>{etb(p.value)}</span>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex min-h-40 flex-1 items-center justify-center text-[13px] text-ink-faint">No sales in the last {rangeDays} days</p>
        )}
        <p className="flex h-9 flex-none items-end gap-1.5 px-1 pb-1 text-xs text-ink-faint">
          <Package className="size-3.5" aria-hidden="true" />
          {formatNumber(cur.products)} products sold, {formatNumber(activeProducts ?? 0)} active in the catalogue
        </p>
      </Column>

      <Column
        label="Monthly journal"
        marker="green"
        className="sm:col-span-2 xl:col-span-1"
        actions={
          <Link href="/admin/reports" aria-label="Open the monthly journal" title="Open the monthly journal" className={iconButton}>
            <ArrowUpRight className="size-4" />
          </Link>
        }
      >
        <ul className="flex flex-1 flex-col gap-2">
          {journal.map((m, i) => {
            const [year, month] = m.key.split("-");
            const day = i === 0 ? ec.day : m.days;
            return (
              <li key={m.key} className={`${cardClass} flex flex-1 flex-col justify-center px-3 py-2.5`}>
                <div className="flex items-center justify-between gap-2">
                  <Link href={`/admin/reports?month=${m.key}`} className="truncate text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-brand-strong">
                    {m.title}
                  </Link>
                  <span className="flex flex-none items-center gap-1">
                    {i === 0 && (
                      <ChangePill
                        current={m.net}
                        previous={sameDays.net}
                        title={`Before VAT, vs the same days of ${ethiopianMonthName(previousMonth.month)}`}
                      />
                    )}
                    <a
                      href={`/api/exports/monthly?year=${year}&month=${month}`}
                      aria-label={`Download the ${m.title} journal (XLSX)`}
                      title="Download XLSX"
                      className={iconButton}
                    >
                      <Download className="size-3.5" />
                    </a>
                  </span>
                </div>
                <p className="mt-1.5 flex items-center gap-3 text-[11px] text-ink-soft tabular-nums">
                  <span className={meta} title={i === 0 ? `Day ${day} of ${m.days}` : "Month complete"}>
                    <CalendarDays className="text-ink-faint" aria-hidden="true" />
                    {day}/{m.days}
                  </span>
                  <span className={meta} title="Receipts">
                    <ReceiptText className="text-ink-faint" aria-hidden="true" />
                    {formatNumber(m.receipts)}
                  </span>
                  <span className="ml-auto" title={`${formatMoney(m.vat)} ETB VAT`}>
                    VAT {compactNumber(m.vat)}
                  </span>
                </p>
              </li>
            );
          })}
        </ul>
      </Column>
    </div>
  );
}
