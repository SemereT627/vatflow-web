import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/session";
import { parseRange } from "@/lib/dashboard";
import { loadSaleableProducts } from "@/lib/products-server";
import { DashboardOverview } from "@/components/dashboard-overview";
import { SaleForm } from "@/components/sale-form";

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/sales");

  const [{ range }, products] = await Promise.all([searchParams, loadSaleableProducts(session.shop.id)]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none items-center justify-between gap-3 px-4 pt-1 pb-4 md:px-8">
        <h1 className="text-2xl font-medium tracking-tight">Receipts &amp; VAT</h1>
        <SaleForm products={products} vatRate={session.shop.vat_rate} />
      </div>
      <DashboardOverview shopId={session.shop.id} rangeDays={parseRange(range)} />
    </div>
  );
}
