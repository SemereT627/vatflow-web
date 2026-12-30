import Link from "next/link";
import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { getCurrentProfile } from "@/lib/session";
import { firstSaleMonth, journalRows, loadJournalColumns, loadJournalSales } from "@/lib/journal";
import { pickMonth } from "@/lib/dashboard";
import { gregorianToEthiopian, journalTitle } from "@/lib/ethiopian";
import { addisTodayIso, formatMoney, formatNumber } from "@/lib/utils";
import { ExportTemplateForm } from "@/components/export-template-form";
import { JournalReceipts, JournalSheet } from "@/components/journal-preview";
import { MonthSelect } from "@/components/month-select";
import { Pill, cardClass } from "@/components/board";
import { Button } from "@/components/ui/button";

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; view?: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/sales");

  const { month: wanted, view } = await searchParams;
  const asFile = view === "file";
  const today = addisTodayIso();
  const now = gregorianToEthiopian(today);
  const first = (await firstSaleMonth(session.shop.id)) ?? now;
  const count = Math.max((now.year - first.year) * 13 + now.month - first.month + 1, 1);
  const { months, chosen, year, month } = pickMonth(today, wanted, count);
  const [columns, sales] = await Promise.all([
    loadJournalColumns(session.shop.id),
    loadJournalSales(session.shop.id, year, month),
  ]);

  const rows = journalRows(sales);
  const sum = (field: "total_value" | "vat" | "value_after_vat") => rows.reduce((total, row) => total + row[field], 0);
  const facts = [
    { label: "Receipts", value: formatNumber(sales.length) },
    { label: "Before VAT", value: formatMoney(sum("total_value")) },
    { label: "VAT", value: formatMoney(sum("vat")) },
    { label: "After VAT", value: formatMoney(sum("value_after_vat")) },
  ];
  const views = [
    { label: "Receipts", href: `/admin/reports?month=${chosen.key}`, active: !asFile },
    { label: "XLSX file", href: `/admin/reports?month=${chosen.key}&view=file`, active: asFile },
  ];

  return (
    <div className="px-4 pt-2 pb-6 md:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Monthly journal</h1>
          <p className="mt-0.5 text-sm text-ink-soft">
            {asFile ? "The sheet exactly as it downloads, one row per item." : "Every receipt of the month with its items and VAT."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ExportTemplateForm columns={columns} />
          <Button asChild>
            <a href={`/api/exports/monthly?year=${year}&month=${month}`} title={`${journalTitle(session.shop.owner_name, month, year)}.xlsx`}>
              <Download />
              Download XLSX
            </a>
          </Button>
        </div>
      </div>

      <section aria-label={`${chosen.title} journal`} className={`${cardClass} mt-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="flex items-center gap-2">
            <MonthSelect value={chosen.key} months={months} />
            {chosen === months[0] && <Pill>So far</Pill>}
          </div>
          <nav aria-label="Show journal as" className="flex gap-1 rounded-lg bg-background p-1">
            {views.map((v) => (
              <Link
                key={v.label}
                href={v.href}
                scroll={false}
                aria-current={v.active ? "true" : undefined}
                className={`flex h-7 items-center rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand-strong ${
                  v.active ? "bg-surface-2" : "text-ink-faint hover:text-foreground"
                }`}
              >
                {v.label}
              </Link>
            ))}
          </nav>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-line px-4 py-4 sm:grid-cols-4">
          {facts.map((f) => (
            <div key={f.label}>
              <dt className="text-xs text-ink-faint">{f.label}</dt>
              <dd className="mt-0.5 text-lg font-medium tabular-nums">{f.value}</dd>
            </div>
          ))}
        </dl>

        {asFile ? <JournalSheet columns={columns} rows={rows} /> : <JournalReceipts sales={sales} />}
      </section>
    </div>
  );
}
