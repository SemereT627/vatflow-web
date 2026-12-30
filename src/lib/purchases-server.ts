import "server-only";
import { createClient } from "@/lib/supabase/server";
import { ethiopianMonthRange } from "@/lib/ethiopian";
import type { Purchase } from "@/lib/types";

/** One Ethiopian month's purchases, rejected ones too, oldest receipt first. */
export async function loadMonthPurchases(shopId: string, year: number, month: number): Promise<Purchase[]> {
  const supabase = await createClient();
  const { start, end } = ethiopianMonthRange(year, month);
  // shortcut: PostgREST returns 1000 rows at most, page like loadMonthSales if a shop buys that much in a month
  const { data, error } = await supabase
    .from("purchases")
    .select(
      "id, seller_tin, seller_name, receipt_number, receipt_date, mrc_number, amount_before_vat, vat, prices_include_vat, status, review_note, purchase_items(id, product_id, description, quantity, unit_cost, products(name, units(short_code)))",
    )
    .eq("shop_id", shopId)
    .gte("receipt_date", start)
    .lte("receipt_date", end)
    .order("receipt_date")
    .order("created_at");
  if (error) throw new Error(error.message);
  return data as unknown as Purchase[];
}
