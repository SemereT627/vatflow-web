"use server";

import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/session";
import { purchaseSchema, type PurchaseInput } from "@/lib/purchases";
import { calcLine } from "@/lib/vat";
import { revalidatePath } from "next/cache";

// Problems are returned, not thrown: production builds hide a thrown message from the browser.
type Result = { error: string } | undefined;

/** Adds a purchase, or changes the one with purchaseId. */
export async function savePurchase(purchaseId: string | null, input: PurchaseInput): Promise<Result> {
  const session = await getCurrentProfile();
  if (!session || session.profile.role !== "admin") return { error: "Only admins can record purchases." };

  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const p = parsed.data;
  const amount = Number(p.amount_before_vat);
  const row = {
    seller_tin: p.seller_tin,
    seller_name: p.seller_name || null,
    receipt_number: p.receipt_number,
    receipt_date: p.receipt_date,
    mrc_number: p.mrc_number || null,
    amount_before_vat: amount,
    vat: p.vat.trim() === "" ? calcLine(1, amount, session.shop.vat_rate).vat : Number(p.vat),
  };

  const supabase = await createClient();
  const { error } = purchaseId
    ? await supabase.from("purchases").update(row).eq("id", purchaseId).eq("shop_id", session.shop.id)
    : await supabase.from("purchases").insert({ ...row, shop_id: session.shop.id });
  if (error) {
    return {
      error:
        error.code === "23505"
          ? `Receipt ${p.receipt_number} from this supplier is already recorded.`
          : "Couldn't save the purchase.",
    };
  }

  revalidatePath("/admin/purchases");
}

export async function deletePurchase(purchaseId: string): Promise<Result> {
  const session = await getCurrentProfile();
  if (!session || session.profile.role !== "admin") return { error: "Only admins can delete purchases." };

  const supabase = await createClient();
  const { error } = await supabase.from("purchases").delete().eq("id", purchaseId).eq("shop_id", session.shop.id);
  if (error) return { error: "Couldn't delete the purchase." };

  revalidatePath("/admin/purchases");
}
