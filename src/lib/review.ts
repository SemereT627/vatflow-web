import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** Receipts waiting for an admin's review. Cached so the rail, header and dashboard share one query per request. */
export const pendingReviewCount = cache(async (shopId: string): Promise<number> => {
  const supabase = await createClient();
  const { count } = await supabase
    .from("sales")
    .select("id", { count: "exact", head: true })
    .eq("shop_id", shopId)
    .eq("review_status", "pending")
    .is("voided_at", null);
  return count ?? 0;
});

export type PendingSale = {
  id: string;
  vat_receipt_number: string;
  sale_date: string;
  created_at: string;
  buyer_name: string | null;
  client_id: string | null;
  profiles: { full_name: string | null } | null;
  sale_items: { description: string; value_after_vat: number }[];
};

/** The `limit` receipts that have waited longest for review. */
export async function oldestPendingSales(shopId: string, limit: number): Promise<PendingSale[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sales")
    .select(
      "id, vat_receipt_number, sale_date, created_at, buyer_name, client_id, profiles!sales_seller_id_fkey(full_name), sale_items(description, value_after_vat)",
    )
    .eq("shop_id", shopId)
    .eq("review_status", "pending")
    .is("voided_at", null)
    .order("sale_date")
    .order("vat_receipt_number")
    .limit(limit);
  if (error) throw new Error("Could not load receipts pending review.");
  return (data ?? []) as unknown as PendingSale[];
}
