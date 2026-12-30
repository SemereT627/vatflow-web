// Self-check for the TASS files: node scripts/check-tass.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { read, utils } from "xlsx";

// Resolve the app's "@/..." imports.
registerHooks({
  resolve(specifier, context, next) {
    if (!specifier.startsWith("@/")) return next(specifier, context);
    const base = new URL(`../src/${specifier.slice(2)}`, import.meta.url).href;
    return next(existsSync(new URL(`${base}.ts`)) ? `${base}.ts` : base, context);
  },
});
const { purchaseDeclaration, salesDeclaration, tassFile } = await import("@/lib/tass");
const { purchaseSchema } = await import("@/lib/purchases");

const sale = (vat_receipt_number, sale_date, changes = {}) => ({
  vat_receipt_number,
  sale_date,
  buyer_tin: "0012345678",
  mrc_number: null,
  review_status: "approved",
  sale_items: [{ description: "CERAMIC (40*40)", quantity: 8, unit_price: 1250.5, units: { label: "Meter square" } }],
  ...changes,
});
const two = sale("00001002", "2026-11-10");
two.sale_items = [two.sale_items[0], { ...two.sale_items[0], description: "GROUT", units: null }];

const { sheet, receipts, leftOut } = salesDeclaration(
  [
    sale("00001003", "2026-11-12", { mrc_number: "ABC0000001" }),
    two,
    sale("00001001", "2026-11-10"),
    sale("00001004", "2026-11-12", { buyer_tin: null }),
    sale("00001005", "2026-11-12", { buyer_tin: "12345" }),
    sale("0000123", "2026-11-12"),
    sale("00001006", "2026-11-12", { review_status: "pending" }),
    sale("00001007", "2026-11-12", { review_status: "rejected" }),
  ],
  { mrc_number: "XYZ0000001", commodity_code: 98 },
);
assert.equal(receipts, 3);
assert.deepEqual(sheet.rows.map((r) => r[2]), ["FS00001001", "FS00001002", "FS00001002", "FS00001003"]);
assert.deepEqual(leftOut.map((l) => l.receipts.join()), ["00001004", "00001005", "0000123", "00001006", "00001007"]);

const open = (s) => {
  const file = tassFile(s);
  assert.equal(file.subarray(0, 4).toString("hex"), "d0cf11e0"); // old .xls container, not .xlsx
  const book = read(file, { cellNF: true });
  return { name: book.SheetNames[0], ws: book.Sheets[book.SheetNames[0]] };
};

const sales = open(sheet);
assert.equal(sales.name, "TIS_SALES");
assert.deepEqual(utils.sheet_to_json(sales.ws, { header: 1, raw: true })[1], [
  12345678, "XYZ0000001", "FS00001001", "01/03/2019", "E", 8, 1250.5, 98, "Unit of Measure => Meter square", "CERAMIC (40*40)",
]);
assert.equal(sales.ws.A2.w, "0012345678"); // shown with its zeros
assert.equal(sales.ws.B5.v, "ABC0000001"); // the sale's own MRC wins

const purchases = open(
  purchaseDeclaration([
    { seller_tin: "0012345678", amount_before_vat: 5000.25, receipt_number: "00002001", receipt_date: "2026-11-20", mrc_number: null, status: "approved" },
    { seller_tin: "0012345678", amount_before_vat: 1, receipt_number: "00002002", receipt_date: "2026-11-20", mrc_number: null, status: "pending" },
    { seller_tin: "0012345678", amount_before_vat: 1, receipt_number: "00002003", receipt_date: "2026-11-20", mrc_number: null, status: "rejected" },
  ]),
);
assert.equal(purchases.ws.A3, undefined); // only approved ones
assert.equal(purchases.ws.A2.v, "0012345678"); // text here
assert.equal(purchases.ws.C2.v, "00002001");
assert.equal(purchases.ws.D2.v, "11/03/2019");

const input = {
  seller_tin: " 0012345678 ", seller_name: "", receipt_number: "fs1", receipt_date: "2026-12-08",
  mrc_number: "abc0000001", amount_before_vat: "100", vat: "",
};
assert.equal(purchaseSchema.parse(input).mrc_number, "ABC0000001");
for (const bad of [{ seller_tin: "12345678" }, { receipt_date: "2099-01-01" }, { mrc_number: "ABC1" }, { amount_before_vat: "" }, { amount_before_vat: "0" }, { amount_before_vat: "1e99" }, { vat: "-1" }]) {
  assert.equal(purchaseSchema.safeParse({ ...input, ...bad }).success, false, JSON.stringify(bad));
}
const item = { product_id: null, description: "Glue", quantity: 1, unit_cost: 5 };
assert.equal(purchaseSchema.safeParse({ ...input, amount_before_vat: "", items: [item] }).success, true); // worked out from the items
assert.equal(purchaseSchema.safeParse({ ...input, items: [{ ...item, quantity: NaN }] }).success, false);
console.log("TASS files OK");
