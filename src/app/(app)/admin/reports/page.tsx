import Link from "next/link";
import { redirect } from "next/navigation";
import { Ban } from "lucide-react";
import { getCurrentProfile } from "@/lib/session";
import { loadSales } from "@/lib/dashboard-server";
import { loadJournalColumns, loadJournalRows } from "@/lib/journal";
import { ethiopianMonthSpans, inSpan, summarize } from "@/lib/dashboard";
import { gregorianToEthiopian, journalTitle } from "@/lib/ethiopian";
import { addisTodayIso, formatMoney, formatNumber } from "@/lib/utils";
import { ExportTemplateForm } from "@/components/export-template-form";
import { JournalPreview } from "@/components/journal-preview";
import { Pill, cardClass, cardLinkClass } from "@/components/board";

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/sales");

  // shortcut: reads every sale to total the months, move the totals into SQL once that gets slow
  const sales = await loadSales(session.shop.id, "2000-01-01");
  const today = addisTodayIso();
  const now = gregorianToEthiopian(today);
  const first = gregorianToEthiopian(sales[0]?.sale_date ?? today);
  const count = Math.max((now.year - first.year) * 13 + now.month - first.month + 1, 1);
  const months = ethiopianMonthSpans(today, count)
    .map((m) => ({ ...m, ...summarize(inSpan(sales, m.start, m.end)) }))
    .filter((m, i) => m.receipts > 0 || i === count - 1) // the current month shows even while it's empty
    .reverse();
  const most = Math.max(...months.map((m) => m.net), 1);

  const wanted = (await searchParams).month;
  const chosen = months.find((m) => m.key === wanted) ?? months[0];
  const [year, month] = chosen.key.split("-").map(Number);
  const [columns, rows] = await Promise.all([
    loadJournalColumns(session.shop.id),
    loadJournalRows(session.shop.id, year, month),
  ]);

  return (
    <div className="px-4 pt-2 pb-6 md:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Monthly journal</h1>
          <p className="text-sm text-ink-soft">Pick a month to see its journal exactly as the XLSX file will have it.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/reports/voided"
            className="inline-flex items-center gap-2 h-9 rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink-soft hover:bg-surface-2 hover:text-foreground"
          >
            <Ban className="h-3.5 w-3.5" />
            Voided sales
          </Link>
          <ExportTemplateForm columns={columns} />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 items-start gap-3 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="Journals" className="min-w-0">
          <ul className="flex gap-2 overflow-x-auto lg:max-h-[80dvh] lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto">
            {months.map((m, i) => (
              <li key={m.key} className="w-52 flex-none lg:w-auto">
                <Link
                  href={`/admin/reports?month=${m.key}`}
                  scroll={false}
                  aria-current={m === chosen ? "page" : undefined}
                  className={`${cardClass} ${cardLinkClass} block px-3 py-2.5 ${m === chosen ? "border-ink-faint bg-surface-2" : ""}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{m.title}</span>
                    {i === 0 && <Pill>So far</Pill>}
                  </span>
                  <span className="mt-2 block h-1.5" title={`${formatMoney(m.net)} ETB before VAT`}>
                    <span className="block h-full rounded-r-[4px] bg-chart" style={{ width: `${(m.net / most) * 100}%` }} />
                  </span>
                  <span className="mt-2 flex justify-between gap-2 text-[11px] text-ink-soft tabular-nums">
                    <span>
                      {formatNumber(m.receipts)} receipt{m.receipts === 1 ? "" : "s"}
                    </span>
                    <span>VAT {formatMoney(m.vat)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <JournalPreview
          title={journalTitle(session.shop.owner_name, month, year)}
          href={`/api/exports/monthly?year=${year}&month=${month}`}
          receipts={chosen.receipts}
          columns={columns}
          rows={rows}
        />
      </div>
    </div>
  );
}
