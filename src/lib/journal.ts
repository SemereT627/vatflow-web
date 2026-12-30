import "server-only";
import { createClient } from "@/lib/supabase/server";
import { compareReceiptNumbers, type ReviewStatus } from "@/lib/sales-query";
import { ethiopianMonthRange, formatEthiopianDate, gregorianToEthiopian } from "@/lib/ethiopian";
import type { TemplateColumn } from "@/lib/export-template";

export type SaleWithItems = {
  review_status: ReviewStatus;
  vat_category: string;
  type_of_sale: number;
  buyer_tin: string | null;
  buyer_name: string | null;
  sale_date: string;
  mrc_number: string | null;
  vat_receipt_number: string;
  sale_items: {
    description: string;
    quantity: number;
    unit_price: number;
    total_value: number;
    vat: number;
    value_after_vat: number;
    units: { export_code: number; short_code: string; label: string } | null;
  }[];
};

/** Flattens one sale + one line item into the field names the export template can reference. */
function buildRow(sale: SaleWithItems, item: SaleWithItems["sale_items"][number]) {
  return {
    vat_category: sale.vat_category,
    calendar_type: "E",
    type_of_sale: sale.type_of_sale,
    buyer_tin: sale.buyer_tin ?? "",
    buyer_name: sale.buyer_name ?? "",
    sale_date_ec: formatEthiopianDate(sale.sale_date),
    mrc_number: sale.mrc_number ?? "",
    vat_receipt_number: sale.vat_receipt_number,
    description: item.description,
    unit_of_measure: item.units?.export_code ?? 9,
    unit_label: item.units?.short_code ?? "",
    quantity: item.quantity,
    unit_price: item.unit_price,
    total_value: item.total_value,
    vat: item.vat,
    value_after_vat: item.value_after_vat,
  };
}
export type JournalRow = ReturnType<typeof buildRow>;

const PAGE = 1000; // PostgREST returns at most 1000 rows per request.

/** Every receipt of one Ethiopian month with its lines, voided ones left out. */
export async function loadMonthSales(shopId: string, year: number, month: number): Promise<SaleWithItems[]> {
  const supabase = await createClient();
  const { start, end } = ethiopianMonthRange(year, month);
  const sales: SaleWithItems[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("sales")
      .select(
        "review_status, vat_category, type_of_sale, buyer_tin, buyer_name, sale_date, mrc_number, vat_receipt_number, sale_items(description, quantity, unit_price, total_value, vat, value_after_vat, units(export_code, short_code, label))",
      )
      .eq("shop_id", shopId)
      .is("voided_at", null)
      .gte("sale_date", start)
      .lte("sale_date", end)
      .order("id")
      .order("id", { referencedTable: "sale_items" })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    sales.push(...((data ?? []) as unknown as SaleWithItems[]));
    if (!data || data.length < PAGE) return sales;
  }
}

/** One Ethiopian month's receipts in journal order: machine ones by number, then handwritten ones by number. */
export async function loadJournalSales(shopId: string, year: number, month: number): Promise<SaleWithItems[]> {
  const sales = await loadMonthSales(shopId, year, month);
  return sales.sort((a, b) => compareReceiptNumbers(a.vat_receipt_number, b.vat_receipt_number));
}

/** The journal's rows, one per receipt line. The XLSX file and the on-screen sheet both use it. */
export const journalRows = (sales: SaleWithItems[]): JournalRow[] =>
  sales.flatMap((sale) => sale.sale_items.map((item) => buildRow(sale, item)));

/** The Ethiopian month of the shop's first sale; null before any sale. */
export async function firstSaleMonth(shopId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sales")
    .select("sale_date")
    .eq("shop_id", shopId)
    .is("voided_at", null)
    .order("sale_date")
    .limit(1);
  if (error) throw new Error(error.message);
  return data[0] ? gregorianToEthiopian(data[0].sale_date) : null;
}

/** The shop's own export columns, or the default ones. */
export async function loadJournalColumns(shopId: string): Promise<TemplateColumn[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("export_templates")
    .select("columns")
    .or(`shop_id.eq.${shopId},shop_id.is.null`)
    .eq("is_active", true)
    .order("shop_id", { ascending: false, nullsFirst: false })
    .limit(1)
    .single();
  return (data?.columns as TemplateColumn[]) ?? [];
}
