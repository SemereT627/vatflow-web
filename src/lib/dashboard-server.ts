import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { DashboardSale } from "@/lib/dashboard";

const PAGE = 1000; // PostgREST returns at most 1000 rows per request.

/** Every sale since `since` that isn't voided, oldest first. */
export async function loadSales(shopId: string, since: string): Promise<DashboardSale[]> {
  const supabase = await createClient();
  const rows: DashboardSale[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("sales")
      .select("id, sale_date, items:sale_items(description, total_value, vat, value_after_vat)")
      .eq("shop_id", shopId)
      .is("voided_at", null)
      .gte("sale_date", since)
      .order("sale_date")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error("Could not load sales.");
    rows.push(...((data ?? []) as DashboardSale[]));
    if (!data || data.length < PAGE) return rows;
  }
}
