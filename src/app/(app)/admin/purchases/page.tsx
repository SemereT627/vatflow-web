import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { getCurrentProfile } from "@/lib/session";
import { loadMonthPurchases } from "@/lib/purchases-server";
import { pickMonth } from "@/lib/dashboard";
import { formatEthiopianDate } from "@/lib/ethiopian";
import { addisTodayIso, formatGregorianDate, formatMoney, formatNumber } from "@/lib/utils";
import { AddPurchase, PurchaseActions } from "@/components/purchase-form";
import { MonthSelect } from "@/components/month-select";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default async function AdminPurchasesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/sales");

  const { months, chosen, year, month } = pickMonth(addisTodayIso(), (await searchParams).month);
  const purchases = await loadMonthPurchases(session.shop.id, year, month);
  const beforeVat = purchases.reduce((sum, p) => sum + p.amount_before_vat, 0);
  const vat = purchases.reduce((sum, p) => sum + p.vat, 0);

  return (
    <div className="px-4 pt-2 pb-6 md:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Purchases</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Receipts from your suppliers, and the file to upload to TASS.</p>
        </div>
        <AddPurchase vatRate={session.shop.vat_rate} />
      </div>

      <div className="mt-6 rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line px-4 py-3 text-xs text-ink-soft">
          <MonthSelect value={chosen.key} months={months} />
          <span>
            {formatNumber(purchases.length)} receipt{purchases.length === 1 ? "" : "s"}
          </span>
          <span>
            Before VAT <span className="num font-medium text-foreground">{formatMoney(beforeVat)} ETB</span>
          </span>
          <span>
            VAT <span className="num font-medium text-foreground">{formatMoney(vat)} ETB</span>
          </span>
          {purchases.length > 0 && (
            <Button asChild className="sm:ml-auto">
              <a href={`/api/exports/tass?kind=purchases&year=${year}&month=${month}`}>
                <Download />
                Download TASS file
              </a>
            </Button>
          )}
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Receipt</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Seller</TableHead>
              <TableHead>MRC</TableHead>
              <TableHead className="text-right">Before VAT</TableHead>
              <TableHead className="text-right">VAT</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {purchases.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.receipt_number}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatEthiopianDate(p.receipt_date)}
                  <span className="block text-xs text-ink-soft">{formatGregorianDate(p.receipt_date)}</span>
                </TableCell>
                <TableCell>
                  {p.seller_name ?? "—"}
                  <span className="block text-xs text-ink-soft tabular-nums">TIN {p.seller_tin}</span>
                </TableCell>
                <TableCell className="text-ink-soft">{p.mrc_number ?? "—"}</TableCell>
                <TableCell className="num text-right">{formatMoney(p.amount_before_vat)}</TableCell>
                <TableCell className="num text-right">{formatMoney(p.vat)}</TableCell>
                <TableCell className="num text-right font-medium">{formatMoney(p.amount_before_vat + p.vat)}</TableCell>
                <TableCell>
                  <PurchaseActions purchase={p} vatRate={session.shop.vat_rate} />
                </TableCell>
              </TableRow>
            ))}
            {purchases.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={8} className="py-20 text-center text-sm text-ink-soft">
                  No purchases in {chosen.title}.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
