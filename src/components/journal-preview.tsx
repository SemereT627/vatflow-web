import { Download } from "lucide-react";
import type { JournalRow } from "@/lib/journal";
import type { TemplateColumn } from "@/lib/export-template";
import { formatMoney, formatNumber } from "@/lib/utils";
import { cardClass } from "@/components/board";
import { Button } from "@/components/ui/button";

const MONEY = ["unit_price", "total_value", "vat", "value_after_vat"];

/** One month's journal drawn as the spreadsheet it downloads as: same columns, same rows, same order. */
export function JournalPreview({
  title,
  href,
  receipts,
  columns,
  rows,
}: {
  title: string;
  href: string;
  receipts: number;
  columns: TemplateColumn[];
  rows: JournalRow[];
}) {
  const sum = (field: "total_value" | "vat" | "value_after_vat") => rows.reduce((total, row) => total + row[field], 0);
  const facts = [
    { label: "Receipts", value: formatNumber(receipts) },
    { label: "Before VAT", value: formatMoney(sum("total_value")) },
    { label: "VAT", value: formatMoney(sum("vat")) },
    { label: "After VAT", value: formatMoney(sum("value_after_vat")) },
  ];

  return (
    <section aria-label={title} className={`${cardClass} flex min-w-0 flex-col`}>
      <div className="flex flex-none flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="text-sm font-medium">{title}</h2>
        <Button asChild>
          <a href={href}>
            <Download />
            Download XLSX
          </a>
        </Button>
      </div>
      <dl className="grid flex-none grid-cols-2 gap-x-4 gap-y-3 border-b border-line px-4 py-3 sm:grid-cols-4">
        {facts.map((f) => (
          <div key={f.label}>
            <dt className="text-xs text-ink-faint">{f.label}</dt>
            <dd className="mt-0.5 text-base font-medium tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>

      {rows.length === 0 || columns.length === 0 ? (
        <p className="flex min-h-60 items-center justify-center px-4 text-center text-[13px] text-ink-faint">
          {rows.length === 0 ? "No receipts this month yet" : "No export columns are set up yet"}
        </p>
      ) : (
        // Focusable so the sheet can be scrolled with the keyboard.
        <div tabIndex={0} role="region" aria-label="Journal rows" className="max-h-[65dvh] overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-strong">
          <table className="w-full border-separate border-spacing-0 text-xs [&_td]:border-r [&_td]:border-b [&_td]:border-line [&_th]:border-r [&_th]:border-b [&_th]:border-line">
            <thead className="sticky top-0 z-[2]">
              <tr>
                <th className="sticky left-0 bg-surface-2 px-2" aria-label="Row" />
                {columns.map((c, i) => (
                  <th
                    key={i}
                    scope="col"
                    className={`h-9 bg-surface-2 px-3 font-medium whitespace-nowrap text-ink-soft ${MONEY.includes(c.field) || c.field === "quantity" ? "text-right" : "text-left"}`}
                  >
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r} className="hover:bg-surface-2">
                  {/* The header is the sheet's row 1. */}
                  <td className="sticky left-0 bg-surface-2 px-2 text-right text-ink-faint tabular-nums">{r + 2}</td>
                  {columns.map((c, i) => {
                    const value = row[c.field as keyof JournalRow];
                    const money = MONEY.includes(c.field);
                    return (
                      <td
                        key={i}
                        className={`h-8 px-3 whitespace-nowrap tabular-nums ${money || c.field === "quantity" ? "text-right" : ""}`}
                      >
                        {money ? formatMoney(value as number) : value}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
