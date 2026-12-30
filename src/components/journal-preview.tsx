import type { JournalRow, SaleWithItems } from "@/lib/journal";
import type { TemplateColumn } from "@/lib/export-template";
import { formatEthiopianDate } from "@/lib/ethiopian";
import { formatGregorianDate, formatMoney, formatNumber } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const MONEY = ["unit_price", "total_value", "vat", "value_after_vat"];

function Empty({ children }: { children: string }) {
  return <p className="flex min-h-60 items-center justify-center px-4 text-center text-[13px] text-ink-faint">{children}</p>;
}

/** One month's receipts, a row each, with their items listed inside. */
export function JournalReceipts({ sales }: { sales: SaleWithItems[] }) {
  if (sales.length === 0) return <Empty>No receipts this month</Empty>;

  return (
    <Table className="text-[13px] tabular-nums">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Date (E.C.)</TableHead>
          <TableHead>Receipt</TableHead>
          <TableHead>Buyer</TableHead>
          <TableHead>Items</TableHead>
          <TableHead className="text-right">Before VAT</TableHead>
          <TableHead className="text-right">VAT</TableHead>
          <TableHead className="text-right">After VAT</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sales.map((sale) => {
          const sum = (field: "total_value" | "vat" | "value_after_vat") =>
            formatMoney(sale.sale_items.reduce((total, item) => total + item[field], 0));
          return (
            <TableRow key={sale.vat_receipt_number} className="align-top">
              <TableCell title={formatGregorianDate(sale.sale_date)}>{formatEthiopianDate(sale.sale_date)}</TableCell>
              <TableCell>{sale.vat_receipt_number}</TableCell>
              <TableCell className="min-w-36 whitespace-normal">
                {sale.buyer_name || (!sale.buyer_tin && <span className="text-ink-faint">Walk-in customer</span>)}
                {sale.buyer_tin && <span className="block text-xs text-ink-soft">TIN {sale.buyer_tin}</span>}
              </TableCell>
              <TableCell className="min-w-48 whitespace-normal">
                <ul className="space-y-1.5">
                  {sale.sale_items.map((item, i) => (
                    <li key={i}>
                      {item.description}
                      <span className="block text-xs text-ink-soft">
                        {formatNumber(item.quantity)} {item.units?.short_code} × {formatMoney(item.unit_price)}
                      </span>
                    </li>
                  ))}
                </ul>
              </TableCell>
              <TableCell className="text-right">{sum("total_value")}</TableCell>
              <TableCell className="text-right">{sum("vat")}</TableCell>
              <TableCell className="text-right font-medium">{sum("value_after_vat")}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/** The same month drawn as the spreadsheet it downloads as: same columns, same rows, same order. */
export function JournalSheet({ columns, rows }: { columns: TemplateColumn[]; rows: JournalRow[] }) {
  if (rows.length === 0) return <Empty>No receipts this month</Empty>;
  if (columns.length === 0) return <Empty>No export columns are set up yet</Empty>;

  return (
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
  );
}
