"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/session";
import { purchaseSchema, type PurchaseInput } from "@/lib/purchases";
import { revalidatePath } from "next/cache";

/** Failures are returned, not thrown: production builds hide the message of a thrown error. */
export type ActionResult = { error: string | null };

/** Every check lives in the database functions (migrations 0005 and 0006); this only calls them. */
async function run(fn: string, args: Record<string, unknown>): Promise<ActionResult> {
  const session = await getCurrentProfile();
  if (!session || session.profile.role !== "admin") {
    return { error: "Only admins can manage purchases and stock." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    // P0001 = a check in the function; its message is written for people.
    if (error.code === "P0001") return { error: error.message };
    console.error(`${fn} failed`, error);
    return { error: "Couldn't save. Try again." };
  }

  revalidatePath("/admin/purchases");
  revalidatePath("/admin/stock");
  revalidatePath("/admin/names");
  revalidatePath("/admin/products");
  revalidatePath("/sales");
  return { error: null };
}

/** Adds a purchase, or replaces the one with purchaseId. Empty amounts are worked out in the database. */
export async function savePurchase(purchaseId: string | null, input: PurchaseInput): Promise<ActionResult> {
  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const p = parsed.data;
  const amount = (text: string) => (text.trim() === "" ? null : Number(text));
  return run("save_purchase", {
    p_purchase_id: purchaseId,
    p_seller_tin: p.seller_tin,
    p_seller_name: p.seller_name,
    p_receipt_number: p.receipt_number,
    p_receipt_date: p.receipt_date,
    p_mrc_number: p.mrc_number,
    p_prices_include_vat: p.prices_include_vat,
    p_amount_before_vat: amount(p.amount_before_vat),
    p_vat: amount(p.vat),
    p_items: p.items,
  });
}

export async function deletePurchase(purchaseId: string) {
  return run("delete_purchase", { p_purchase_id: purchaseId });
}

export async function approvePurchase(purchaseId: string) {
  return run("approve_purchase", { p_purchase_id: purchaseId });
}

export async function rejectPurchase(purchaseId: string, note: string) {
  return run("reject_purchase", { p_purchase_id: purchaseId, p_note: note });
}

export async function adjustStock(productId: string, quantity: number, reason: string) {
  return run("adjust_stock", { p_product_id: productId, p_quantity: quantity, p_reason: reason });
}

/** "Same item": remembers it and links the receipts already waiting. */
export async function matchName(name: string, productId: string) {
  return run("match_name", { p_name: name, p_product_id: productId });
}

/** "Different item". A null product means the name isn't a stock item at all. */
export async function keepNamesApart(name: string, productId: string | null) {
  return run("keep_names_apart", { p_name: name, p_product_id: productId });
}

export async function mergeProducts(keepId: string, dropId: string) {
  return run("merge_products", { p_keep: keepId, p_drop: dropId });
}
