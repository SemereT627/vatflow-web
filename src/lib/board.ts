import "server-only";
import { createClient } from "@/lib/supabase/server";
import { MACHINE_PATTERN, type ReceiptSeries, type ReviewStatus } from "@/lib/sales-query";

const CARDS = 20; // per column; the rest are one click away on the Sales page

export type BoardSale = {
  id: string;
  vat_receipt_number: string;
  sale_date: string;
  buyer_name: string | null;
  client_id: string | null;
  profiles: { full_name: string | null } | null;
  sale_items: { description: string; value_after_vat: number }[];
};
export type BoardColumn = { key: ReviewStatus | "voided"; label: string; href: string; total: number; sales: BoardSale[] };

/** Receipts by review state; voided ones only ever show in their own column. */
export async function loadBoard(shopId: string, series: ReceiptSeries, oldestFirst: boolean): Promise<BoardColumn[]> {
  const supabase = await createClient();
  const suffix = series ? `series=${series}` : "";

  const column = async (key: BoardColumn["key"], label: string, href: string): Promise<BoardColumn> => {
    let query = supabase
      .from("sales")
      .select(
        "id, vat_receipt_number, sale_date, buyer_name, client_id, profiles!sales_seller_id_fkey(full_name), sale_items(description, value_after_vat)",
        { count: "exact" },
      )
      .eq("shop_id", shopId);
    query = key === "voided" ? query.not("voided_at", "is", null) : query.is("voided_at", null).eq("review_status", key);
    if (series === "machine") query = query.like("vat_receipt_number", MACHINE_PATTERN);
    if (series === "handwritten") query = query.not("vat_receipt_number", "like", MACHINE_PATTERN);

    const { data, count, error } = await query
      .order("sale_date", { ascending: oldestFirst })
      .order("vat_receipt_number", { ascending: oldestFirst })
      .limit(CARDS);
    if (error) throw new Error("Could not load receipts for the board.");
    return { key, label, href, total: count ?? 0, sales: (data ?? []) as unknown as BoardSale[] };
  };

  return Promise.all([
    column("pending", "Pending review", `/sales?review=pending${suffix && `&${suffix}`}`),
    column("rejected", "Needs fixing", `/sales?review=rejected${suffix && `&${suffix}`}`),
    column("approved", "Approved", `/sales${suffix && `?${suffix}`}`),
    column("voided", "Voided", "/admin/reports/voided"),
  ]);
}
