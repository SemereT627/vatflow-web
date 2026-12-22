import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, Download, Package, ReceiptText } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { pendingReviewCount } from "@/lib/review";
import { loadSaleableProducts } from "@/lib/products-server";
import { ethiopianMonthName, ethiopianMonthRange, gregorianToEthiopian } from "@/lib/ethiopian";
import { addisTodayIso, formatMoney, formatNumber } from "@/lib/utils";
import { CardHead, Column, Pill, Ring, cardClass, cardLinkClass, iconButton, type Tone } from "@/components/board";
import { AddSale } from "@/components/receipt-board";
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
  signedPct,
  summarize,
  weekSpans,
  weekdayTotals,
  type DashboardSale,
  type RangeDays,
} from "@/lib/dashboard";

const PAGE = 1000; // PostgREST returns at most 1000 rows per request.

async function loadSales(shopId: string, since: string): Promise<DashboardSale[]> {
  const supabase = await createClient();
  const rows: DashboardSale[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("sales")
      .select("id, seller_id, sale_date, vat_receipt_number, client_id, items:sale_items(description, total_value, vat, value_after_vat)")
      .eq("shop_id", shopId)
      .is("voided_at", null)
      .gte("sale_date", since)
      .order("sale_date")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error("Could not load sales for the dashboard.");
    rows.push(...((data ?? []) as DashboardSale[]));
    if (!data || data.length < PAGE) return rows;
  }
}

const WEEKDAY_WEEKS = 16;

const share = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
const etb = (value: number) => `${compactNumber(value)} ETB`;

/** % change pill; `upIsGood: false` keeps it grey (e.g. more handwritten receipts isn't a win). */
function ChangePill({ current, previous, upIsGood = true, title }: { current: number; previous: number; upIsGood?: boolean; title: string }) {
  const change = pctChange(current, previous);
  if (change === null) return null;
  const tone: Tone = !upIsGood || change === 0 ? "grey" : change >= 0 ? "green" : "red";
  return (
    <Pill tone={tone} title={title}>
      {signedPct(change)}
    </Pill>
  );
}

/** One figure as a board card: context strip, label, value and a pill. */
function StatCard({
  href,
  head,
  label,
  value,
  title,
  pill,
}: {
  href: string;
  head: [string, string];
  label: string;
  value: string;
  title?: string;
  pill?: ReactNode;
}) {
  return (
    <Link href={href} className={`${cardClass} ${cardLinkClass} flex flex-1 flex-col`}>
      <CardHead label={head[0]} value={head[1]} />
      <span className="flex flex-1 flex-col justify-center px-3 py-3">
        <span className="text-[13px] text-ink-soft">{label}</span>
        <span className="mt-1 flex items-center justify-between gap-2">
          <span className="truncate text-xl font-medium tracking-tight" title={title}>
            {value}
          </span>
          {pill}
        </span>
      </span>
    </Link>
  );
}

const meta = "flex items-center gap-1 whitespace-nowrap [&_svg]:size-3 [&_svg]:flex-none";

/** Default view of the dashboard, laid out as board columns. */
export async function DashboardOverview({ shopId, vatRate, rangeDays }: { shopId: string; vatRate: number; rangeDays: RangeDays }) {
  const today = addisTodayIso();
  const start = addDays(today, -(rangeDays - 1));
  const prevStart = addDays(start, -rangeDays);

  const months = ethiopianMonthSpans(today, 24); // 12 shown + the 12 before, for the year-on-year change
  const weeks = weekSpans(today, 24);
  const days = daySpans(today, 28);
  const since = [months[0].start, weeks[0].start, days[0].start, prevStart].sort()[0];

  const supabase = await createClient();
  const [all, pending, { count: activeProducts }, products] = await Promise.all([
    loadSales(shopId, since),
    pendingReviewCount(shopId),
    supabase.from("products").select("id", { count: "exact", head: true }).eq("shop_id", shopId).eq("is_active", true),
    loadSaleableProducts(shopId),
  ]);

  const current = inSpan(all, start, today);
  const cur = summarize(current);
  const prev = summarize(inSpan(all, prevStart, addDays(start, -1)));
  const average = cur.receipts ? cur.gross / cur.receipts : 0;
  const prevAverage = prev.receipts ? prev.gross / prev.receipts : 0;
  const versus = `vs previous ${rangeDays} days`;
  const mobile = Math.round(share(cur.mobile, cur.receipts));

  const money = [
    { label: "Gross sales", now: cur.gross, before: prev.gross, href: "/sales" },
    { label: "Sales before VAT", now: cur.net, before: prev.net, href: "/sales" },
    { label: "VAT collected", now: cur.vat, before: prev.vat, href: "/admin/reports" },
    { label: "Average receipt", now: average, before: prevAverage, href: "/sales" },
  ];

  // Each view shows the latest 12 (or 14) spans and compares their total with the same number before.
  const view = (key: string, label: string, spans: typeof months, shown: number, against: string): TrendView => {
    const bars = barsFor(all, spans);
    const shownBars = bars.slice(-shown);
    shownBars[0] = { ...shownBars[0], label: spans[spans.length - shown].fullLabel }; // first bar always names its month
    const total = shownBars.reduce((s, b) => s + b.value, 0);
    const before = bars.slice(-shown * 2, -shown).reduce((s, b) => s + b.value, 0);
    return { key, label, bars: shownBars, total, change: pctChange(total, before), against };
  };
  const trend = [
    view("daily", "Daily", days, 14, "previous 14 days"),
    view("weekly", "Weekly", weeks, 12, "previous 12 weeks"),
    view("monthly", "Monthly", months, 12, "previous 12 months"),
  ];

  const shares = productShares(current);
  const weekdays = weekdayTotals(all, today, WEEKDAY_WEEKS);
  const weekdayMax = Math.max(...weekdays.byWeekday.map((d) => d.value));

  // This Ethiopian month so far is compared with the same days of the month before
  // (Nehase stands in for Pagume, which is only 5–6 days long).
  const ec = gregorianToEthiopian(today);
  const previousMonth = ec.month === 1 ? { year: ec.year - 1, month: 12 } : { year: ec.year, month: ec.month - 1 };
  const previousSpan = ethiopianMonthRange(previousMonth.year, previousMonth.month);
  const sameDays = summarize(
    inSpan(all, previousSpan.start, [addDays(previousSpan.start, ec.day - 1), previousSpan.end].sort()[0]),
  );
  const journal = months
    .slice(-4)
    .reverse()
    .map((m) => ({ ...m, ...summarize(inSpan(all, m.start, m.end)), days: (Date.parse(m.end) - Date.parse(m.start)) / 86_400_000 + 1 }));

  return (
    <div className="grid grid-cols-1 gap-3 px-4 pb-6 md:px-8 lg:grid-cols-2 xl:grid-cols-4">
      <Column label="Sales" marker="blue">
        <div className="flex flex-1 flex-col gap-2">
          {money.map((m) => (
            <StatCard
              key={m.label}
              href={m.href}
              head={["Previous", etb(m.before)]}
              label={m.label}
              value={etb(m.now)}
              title={`${formatMoney(m.now)} ETB`}
              pill={<ChangePill current={m.now} previous={m.before} title={versus} />}
            />
          ))}
        </div>
      </Column>

      <Column label="Sales before VAT" marker="violet" className="lg:order-first lg:col-span-2 xl:order-none">
        <SalesTrend views={trend} initial="weekly" />
      </Column>

      <Column label="Receipts" marker="orange" count={cur.receipts}>
        <div className="flex flex-1 flex-col gap-2">
          <StatCard
            href="/sales?review=pending"
            head={["Status", pending ? "Waiting for you" : "All reviewed"]}
            label="Pending review"
            value={formatNumber(pending)}
            pill={pending ? <Pill tone="orange">Review</Pill> : <Pill tone="green">Clear</Pill>}
          />
          <StatCard
            href="/admin/sellers"
            head={["Active sellers", formatNumber(cur.sellers)]}
            label="Receipts issued"
            value={formatNumber(cur.receipts)}
            pill={<ChangePill current={cur.receipts} previous={prev.receipts} title={versus} />}
          />
          <StatCard
            href="/sales"
            head={["Previous", `${Math.round(share(prev.mobile, prev.receipts))}%`]}
            label="Recorded on mobile"
            value={`${mobile}%`}
            pill={<Pill tone="blue">{formatNumber(cur.mobile)}</Pill>}
          />
          <StatCard
            href="/sales?series=handwritten"
            head={["Previous", formatNumber(prev.handwritten)]}
            label="Handwritten"
            value={formatNumber(cur.handwritten)}
            pill={<ChangePill current={cur.handwritten} previous={prev.handwritten} upIsGood={false} title={versus} />}
          />
        </div>
        <AddSale products={products} vatRate={vatRate} />
      </Column>

      <Column
        label="Top products"
        marker="violet"
        count={cur.products}
        className="lg:col-span-2"
        actions={
          <Link href="/admin/products" aria-label="Open products" title="Open products" className={iconButton}>
            <ArrowUpRight className="size-4" />
          </Link>
        }
      >
        {shares.length > 0 ? (
          <ul className="grid flex-1 gap-2 sm:grid-cols-2">
            {shares.map((p, i) => (
              <li key={p.name} className={`${cardClass} flex flex-col sm:last:odd:col-span-2`}>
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

      <Column label="Busiest days" marker="blue">
        <div className={`${cardClass} flex flex-1 flex-col`}>
          <CardHead label="Period" value={`Last ${WEEKDAY_WEEKS} weeks`} />
          <ul className="flex flex-1 flex-col justify-around gap-2.5 px-3 py-3">
            {weekdays.byWeekday.map((d) => (
              <li key={d.label} className="grid grid-cols-[2rem_1fr_2rem] items-center gap-2 text-xs" title={`${formatMoney(d.value)} ETB before VAT`}>
                <span className="text-ink-soft">{d.label}</span>
                <span className="h-2">
                  <span className="block h-full rounded-r-[4px] bg-chart" style={{ width: `${share(d.value, weekdayMax)}%` }} />
                </span>
                <span className="text-right tabular-nums">{Math.round(share(d.value, weekdays.total))}%</span>
              </li>
            ))}
          </ul>
          <dl className="border-t border-line px-3 py-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-faint">Best day</dt>
              <dd>{weekdays.peak ?? "None yet"}</dd>
            </div>
            <div className="mt-1.5 flex justify-between gap-2">
              <dt className="text-ink-faint">Days with sales</dt>
              <dd className="tabular-nums">
                {weekdays.daysWithSales} of {weekdays.days}
              </dd>
            </div>
          </dl>
        </div>
      </Column>

      <Column
        label="Monthly journal"
        marker="green"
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
                  <Link href={`/sales?period=${m.key}`} className="truncate text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-brand-strong">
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
