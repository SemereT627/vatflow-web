import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { getCurrentProfile } from "@/lib/session";
import { loadMonthPurchases } from "@/lib/purchases-server";
import { pickMonth } from "@/lib/dashboard";
import { loadNameDecisions, loadSaleableProducts } from "@/lib/products-server";
import { addisTodayIso, formatMoney, formatNumber } from "@/lib/utils";
import { AddPurchase, type PurchaseFormContext } from "@/components/purchase-form";
import { PurchasesTable } from "@/components/purchases-table";
import { MonthSelect } from "@/components/month-select";
import { Button } from "@/components/ui/button";

export default async function AdminPurchasesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/sales");

  const { months, chosen, year, month } = pickMonth(addisTodayIso(), (await searchParams).month);
  const [purchases, products, decisions] = await Promise.all([
    loadMonthPurchases(session.shop.id, year, month),
    loadSaleableProducts(session.shop.id),
    loadNameDecisions(session.shop.id),
  ]);
  const form: PurchaseFormContext = { products, decisions, shopTin: session.shop.tin, vatRate: session.shop.vat_rate };
  // The totals are those of the TASS file, which takes every receipt. Approval is only about stock.
  const waiting = purchases.filter((p) => p.status === "pending").length;
  const rejected = purchases.filter((p) => p.status === "rejected").length;
  const beforeVat = purchases.reduce((sum, p) => sum + p.amount_before_vat, 0);
  const vat = purchases.reduce((sum, p) => sum + p.vat, 0);

  return (
    <div className="px-4 pt-2 pb-6 md:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Purchases</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Receipts from your suppliers, and the file to upload to TASS. Approving one adds its items to stock.</p>
        </div>
        <AddPurchase {...form} />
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
          {waiting > 0 && <span className="font-medium text-warn">{formatNumber(waiting)} waiting for approval, not in stock yet</span>}
          {rejected > 0 && (
            <span className="font-medium text-critical">{formatNumber(rejected)} rejected but still in the TASS file: fix or delete</span>
          )}
          {purchases.length > 0 && (
            <Button asChild className="sm:ml-auto">
              <a href={`/api/exports/tass?kind=purchases&year=${year}&month=${month}`}>
                <Download />
                Download TASS file
              </a>
            </Button>
          )}
        </div>

        <PurchasesTable purchases={purchases} monthTitle={chosen.title} form={form} />
      </div>
    </div>
  );
}
