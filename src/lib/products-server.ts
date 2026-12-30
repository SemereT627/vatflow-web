import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { SaleableProduct } from "@/components/sale-form";
import type { NameDecision } from "@/lib/match";
import type { ProductStock } from "@/lib/types";

/** Active products for the sale form's item picker. */
export async function loadSaleableProducts(shopId: string): Promise<SaleableProduct[]> {
  const supabase = await createClient();
  const [{ data }, { data: stock }] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, unit_price_before_vat, unit_of_measure, units(short_code)")
      .eq("shop_id", shopId)
      .eq("is_active", true)
      .order("name"),
    supabase.rpc("product_stock"),
  ]);
  const available = new Map(((stock ?? []) as ProductStock[]).map((s) => [s.product_id, s.available]));
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    unit_price_before_vat: p.unit_price_before_vat,
    unit_of_measure: p.unit_of_measure,
    unit_short_code: (p.units as unknown as { short_code: string } | null)?.short_code ?? "—",
    available: available.get(p.id) ?? null,
  }));
}

/** What the admin already decided about item names. */
// ponytail: newest 1000 only (the API's cap); older names would be asked about again.
export async function loadNameDecisions(shopId: string): Promise<NameDecision[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("name_decisions")
    .select("name, product_id, is_same")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load item names.");
  return data;
}
