import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { SaleableProduct } from "@/components/sale-form";

/** Active products for the sale form's item picker. */
export async function loadSaleableProducts(shopId: string): Promise<SaleableProduct[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("id, name, unit_price_before_vat, unit_of_measure, units(short_code)")
    .eq("shop_id", shopId)
    .eq("is_active", true)
    .order("name");
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    unit_price_before_vat: p.unit_price_before_vat,
    unit_of_measure: p.unit_of_measure,
    unit_short_code: (p.units as unknown as { short_code: string } | null)?.short_code ?? "—",
  }));
}
