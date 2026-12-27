import { z } from "zod";
import { addisTodayIso } from "@/lib/utils";

/** A machine registration code: 10 letters and digits, e.g. ABC0012345. */
export const mrcField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^([A-Z0-9]{10})?$/, "An MRC has 10 letters and digits, e.g. ABC0012345.");

const isAmount = (v: string) => v.trim() !== "" && Number(v) >= 0 && Number(v) < 1e12;

/** Checked in the form and again in the server action. */
export const purchaseSchema = z.object({
  seller_tin: z.string().trim().regex(/^\d{10}$/, "A TIN has 10 digits. Keep the zeros in front."),
  seller_name: z.string().trim(),
  receipt_number: z.string().trim().toUpperCase().min(1, "Enter the receipt number."),
  receipt_date: z.iso.date("Enter the receipt date.").refine((v) => v <= addisTodayIso(), "The date can't be in the future."),
  mrc_number: mrcField,
  amount_before_vat: z.string().refine((v) => isAmount(v) && Number(v) > 0, "Enter an amount greater than zero."),
  vat: z.string().refine((v) => v.trim() === "" || isAmount(v), "Enter the VAT, or leave it empty."),
});
export type PurchaseInput = z.infer<typeof purchaseSchema>;
