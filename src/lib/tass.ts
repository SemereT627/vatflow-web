import { utils, write } from "xlsx";
import { formatEthiopianDate } from "@/lib/ethiopian";
import type { SaleWithItems } from "@/lib/journal";
import type { Purchase, Shop } from "@/lib/types";

/**
 * The two files the Ministry of Revenues TASS site takes. Sheet names, headers
 * (typos and spaces included) and cell types copy its samples, salesExternal.xls
 * and sampleTp.xls. Dates are text, dd/mm/yyyy in the Ethiopian calendar ("E").
 */
export type TassSheet = { name: string; headers: string[]; rows: (string | number | null)[][] };

const SALES_HEADERS = [
  "BUYER_TIN",
  "MRC",
  "RCPT_NUM",
  "RCPT_DATE",
  "Calendar Type (G or E)",
  "QUANTITY",
  "PRICE",
  "COM_CODE",
  "COM_DETAIL",
  "DESCRIPTION",
];
const PURCHASE_HEADERS = [
  "Seller TIN",
  "Amount paid",
  "Receipt Number",
  " Receipt date",
  "calader type(G or E",
  "MRC (10 Digit)",
];

/** Why a receipt can't go in the file, or null when it can. */
function leftOutReason(sale: SaleWithItems): string | null {
  if (!sale.buyer_tin) return "no buyer TIN";
  if (!/^\d{10}$/.test(sale.buyer_tin)) return "buyer TIN isn't 10 digits";
  if (!/^\d{8}$/.test(sale.vat_receipt_number)) return "handwritten receipt";
  if (sale.review_status === "pending") return "waiting for review";
  if (sale.review_status === "rejected") return "sent back for fixing";
  return null;
}

/** Sales with a buyer TIN, oldest first, one row per receipt line. */
export function salesDeclaration(sales: SaleWithItems[], shop: Pick<Shop, "mrc_number" | "commodity_code">) {
  const leftOut = new Map<string, string[]>();
  const included = sales
    .filter((sale) => {
      const reason = leftOutReason(sale);
      if (reason) leftOut.set(reason, [...(leftOut.get(reason) ?? []), sale.vat_receipt_number]);
      return !reason;
    })
    .sort((a, b) => a.sale_date.localeCompare(b.sale_date) || a.vat_receipt_number.localeCompare(b.vat_receipt_number));

  const sheet: TassSheet = {
    name: "TIS_SALES",
    headers: SALES_HEADERS,
    rows: included.flatMap((sale) =>
      sale.sale_items.map((item) => [
        sale.buyer_tin,
        sale.mrc_number ?? shop.mrc_number,
        `FS${sale.vat_receipt_number}`,
        formatEthiopianDate(sale.sale_date),
        "E",
        item.quantity,
        item.unit_price, // per unit, before VAT
        shop.commodity_code,
        item.units ? `Unit of Measure => ${item.units.label}` : null,
        item.description,
      ]),
    ),
  };
  return { sheet, receipts: included.length, leftOut: [...leftOut].map(([reason, receipts]) => ({ reason, receipts })) };
}

/** Approved purchases only: a waiting or rejected one may still be wrong. */
export function purchaseDeclaration(purchases: Purchase[]): TassSheet {
  return {
    name: "Sheet1",
    headers: PURCHASE_HEADERS,
    rows: purchases.filter((p) => p.status === "approved").map((p) => [
      p.seller_tin,
      p.amount_before_vat,
      p.receipt_number,
      formatEthiopianDate(p.receipt_date),
      "E",
      p.mrc_number,
    ]),
  };
}

/** The old .xls format, as in the samples; exceljs only writes .xlsx. */
export function tassFile({ name, headers, rows }: TassSheet): Buffer {
  const sheet = utils.aoa_to_sheet([headers, ...rows]);
  for (const [ref, cell] of Object.entries(sheet)) {
    if (ref.startsWith("!") || cell.t !== "s") continue;
    // The sales sample holds the buyer TIN as a number; the format keeps its leading zeros on screen.
    if (name === "TIS_SALES" && /^A\d+$/.test(ref) && ref !== "A1") Object.assign(cell, { t: "n", v: Number(cell.v), z: "0000000000" });
    else cell.z = "@"; // text, so Excel doesn't turn a retyped date or number into something else
  }
  const book = utils.book_new();
  utils.book_append_sheet(book, sheet, name);
  return write(book, { type: "buffer", bookType: "biff8" });
}
