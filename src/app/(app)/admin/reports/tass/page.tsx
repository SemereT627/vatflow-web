import Link from "next/link";
import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { getCurrentProfile } from "@/lib/session";
import { loadMonthSales } from "@/lib/journal";
import { salesDeclaration } from "@/lib/tass";
import { pickMonth } from "@/lib/dashboard";
import { addisTodayIso, formatNumber } from "@/lib/utils";
import { MonthSelect } from "@/components/month-select";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default async function TassSalesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/sales");

  const { months, chosen, year, month } = pickMonth(addisTodayIso(), (await searchParams).month);
  const { sheet, receipts, leftOut } = salesDeclaration(await loadMonthSales(session.shop.id, year, month), session.shop);
  const ready = !!session.shop.mrc_number && !!session.shop.commodity_code;

  return (
    <div className="px-4 pt-2 pb-6 md:px-8">
      <h1 className="text-2xl font-medium tracking-tight">TASS sales</h1>
      <p className="mt-0.5 text-sm text-ink-soft">Sales with a buyer TIN, oldest first, exactly as the TASS file will have them.</p>

      {!ready && (
        <p className="mt-4 rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn">
          The file needs your MRC and commodity code.{" "}
          <Link href="/admin/settings" className="font-medium underline">
            Add them in Shop settings
          </Link>
        </p>
      )}

      <div className="mt-6 rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line px-4 py-3 text-xs text-ink-soft">
          <MonthSelect value={chosen.key} months={months} />
          <span>
            {formatNumber(receipts)} receipt{receipts === 1 ? "" : "s"}, {formatNumber(sheet.rows.length)} row
            {sheet.rows.length === 1 ? "" : "s"}
          </span>
          {ready && receipts > 0 && (
            <Button asChild className="sm:ml-auto">
              <a href={`/api/exports/tass?kind=sales&year=${year}&month=${month}`}>
                <Download />
                Download TASS file
              </a>
            </Button>
          )}
        </div>

        {leftOut.length > 0 && (
          <div className="border-b border-line px-4 py-3 text-xs text-ink-soft">
            <h2 className="font-medium text-foreground">Left out of the file</h2>
            <ul className="mt-1 space-y-0.5">
              {leftOut.map(({ reason, receipts: numbers }) => (
                <li key={reason}>
                  {formatNumber(numbers.length)} {reason}
                  {/* Most sales have no TIN; listing those would bury the ones to act on. */}
                  {reason !== "no buyer TIN" && `: ${numbers.map((n) => `#${n}`).join(", ")}`}
                </li>
              ))}
            </ul>
          </div>
        )}

        <Table>
          <TableHeader>
            <TableRow>
              {sheet.headers.map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sheet.rows.map((row, r) => (
              <TableRow key={r}>
                {row.map((value, c) => (
                  <TableCell key={c} className="whitespace-nowrap tabular-nums">
                    {value ?? "—"}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {sheet.rows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={sheet.headers.length} className="py-20 text-center text-sm text-ink-soft">
                  No sales to declare in {chosen.title}.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
