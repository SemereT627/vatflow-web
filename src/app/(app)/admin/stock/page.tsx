import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/session";
import { loadSaleableProducts } from "@/lib/products-server";
import type { ProductStock } from "@/lib/types";
import { StockAdjustForm } from "@/components/stock-adjust-form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const COLUMNS = ["Bought", "Corrections", "Sold", "Waiting", "Left", "Available"];

// ponytail: one unpaged list, capped at 1000 items by the API; page it if a shop tracks more.
export default async function StockPage() {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/sales");

  const supabase = await createClient();
  const [{ data, error }, products] = await Promise.all([
    supabase.rpc("product_stock"),
    loadSaleableProducts(session.shop.id),
  ]);
  if (error) throw new Error("Could not load stock.");
  const rows = data as ProductStock[];

  return (
    <div className="px-4 pt-2 pb-6 md:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Stock</h1>
          <p className="mt-0.5 text-sm text-ink-soft">
            Left is what you bought minus what was sold. Available also sets aside sales waiting for review.
          </p>
        </div>
        <StockAdjustForm products={products} />
      </div>

      <div className="mt-6 rounded-xl border border-line bg-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead>
              {COLUMNS.map((c) => (
                <TableHead key={c} className="text-right">{c}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.product_id}>
                <TableCell className="font-medium">
                  {r.name} <span className="font-normal text-ink-faint">{r.unit}</span>
                </TableCell>
                {[r.bought, r.adjusted, r.sold, r.waiting, r.left_quantity, r.available].map((value, i) => (
                  <TableCell
                    key={COLUMNS[i]}
                    className={`num text-right ${i > 3 ? "font-medium" : "text-ink-soft"} ${i > 3 && value < 0 ? "text-critical" : ""}`}
                  >
                    {value.toLocaleString("en-US", { maximumFractionDigits: 3 })}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={7} className="py-20 text-center text-sm text-ink-soft">
                  No items tracked yet. Approve a purchase and its items appear here.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
