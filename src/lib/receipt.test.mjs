// pnpm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { findDuplicates, findMatch, similarity } from "./match.ts";
import { parseReceipt, parseReceiptDate } from "./receipt-parse.ts";

const today = "2026-12-25";
const parse = (text) => parseReceipt(text, { today, ownTin: "0099999999" });

test("names that look alike", () => {
  const alike = (a, b) => similarity(a, b) > 0.75;
  assert.ok(alike("Adhesive", "Adesive"));
  assert.ok(alike("WHITE  CEMENT", "cement white"));
  assert.ok(alike("Super Glue", "superglue"));
  assert.ok(alike("ሠላም ሲሚንቶ", "ሰላም ሲሚንቶ"));
  assert.ok(!alike("Pipe 20mm", "Pipe 25mm"));
  assert.ok(!alike("Glue", "Blue"));
  assert.ok(!alike("Cement", "Paint"));
});

test("the admin's decision wins over the guess", () => {
  const products = [{ id: "1", name: "Adhesive" }, { id: "2", name: "Tape" }];
  assert.deepEqual(findMatch("adhesive ", products, []), { product: products[0], certain: true });
  assert.deepEqual(findMatch("Adesive", products, []), { product: products[0], certain: false });
  assert.equal(findMatch("Adesive", products, [{ name: "adesive", product_id: "1", is_same: false }]), null);
  assert.deepEqual(findMatch("Adesive", products, [{ name: "ADESIVE", product_id: "2", is_same: true }]), { product: products[1], certain: true });
  assert.equal(findMatch("Cement", products, []), null);
});

test("duplicate products", () => {
  const p = (id, name, unit_of_measure = "pc") => ({ id, name, unit_of_measure });
  const list = [p("1", "Adhesive"), p("2", "Adesive"), p("3", "Adhesive", "kg"), p("4", "Tape")];
  assert.deepEqual(findDuplicates(list, []).map((d) => d.map((x) => x.id)), [["1", "2"]]);
  assert.equal(findDuplicates(list, [{ name: "Adesive", product_id: "1", is_same: false }]).length, 0);
});

test("fiscal machine slip: quantity above the name", () => {
  const draft = parse(`TIN: 0012345678
ABC TRADING PLC
ADDIS ABABA, BOLE SUB CITY
TEL. 0911223344
FS No. 00001234
MRC: ABC0012345
25/12/2026 10:34
BUYER TIN: 0099999999
10 x 150.00
ADHESIVE *1,500.00
2.5 x 80.00
WIRE NAILS *200.00
TAPE *45.00
------------------
TXBL1 *1,745.00
TAX1 15.00% *261.75
TOTAL *2,006.75
CASH *2,006.75
ITEM# 3`);
  assert.deepEqual(draft, {
    seller_name: "ABC TRADING PLC",
    seller_tin: "0012345678",
    receipt_number: "FS00001234",
    mrc_number: "ABC0012345",
    receipt_date: "2026-12-25",
    prices_include_vat: false,
    printed_total: 1745,
    items: [
      { description: "ADHESIVE", quantity: 10, unit_cost: 150 },
      { description: "WIRE NAILS", quantity: 2.5, unit_cost: 80 },
      { description: "TAPE", quantity: 1, unit_cost: 45 },
    ],
  });
});

test("slip with the name above the quantity, VAT included", () => {
  const draft = parse(`Selam Building Materials
TIN 0055555555
Receipt No: 778
12-04-2019
Cement
4 x 1,150.00 4,600.00
White paint
2 x 575.00 1,150.00
TOTAL 5,750.00
VAT 750.00`);
  assert.equal(draft.seller_name, "Selam Building Materials");
  assert.equal(draft.receipt_number, "778");
  assert.equal(draft.receipt_date, "2026-12-21"); // 12 Tahsas 2019 E.C.
  assert.equal(draft.prices_include_vat, true);
  assert.deepEqual(draft.items, [
    { description: "Cement", quantity: 4, unit_cost: 1150 },
    { description: "White paint", quantity: 2, unit_cost: 575 },
  ]);
});

test("printed invoice table", () => {
  const draft = parse(`KIDUS IMPORT AND DISTRIBUTION
Tel 0115 55 55 55
Supplier TIN: 0011111111
Cash Sales Invoice No. INV-0042 Date: 20/12/2026
Bill to: My shop TIN: 0099999999
No | Description | Unit | Qty | Unit Price | Total
1 | Adesive 1kg | PCS | 24 | 100.00 | 2,400.00
2. PVC pipe 20 mm 6 m Pcs 10 85.50 855.00
3 Masking tape 5 Roll 30.00 150.00
Sub total 3,405.00
VAT (15%) 510.75
Grand Total 3,915.75`);
  assert.equal(draft.seller_name, "KIDUS IMPORT AND DISTRIBUTION");
  assert.equal(draft.seller_tin, "0011111111");
  assert.equal(draft.receipt_number, "INV-0042");
  assert.equal(draft.prices_include_vat, false);
  assert.equal(draft.printed_total, 3405);
  assert.deepEqual(draft.items, [
    { description: "Adesive 1kg", quantity: 24, unit_cost: 100 },
    { description: "PVC pipe 20 mm 6 m", quantity: 10, unit_cost: 85.5 },
    { description: "Masking tape", quantity: 5, unit_cost: 30 },
  ]);
});

test("text with nothing useful in it", () => {
  for (const text of ["", "~~ .. 12", "hello\nworld"]) assert.deepEqual(parse(text).items, []);
});

test("dates", () => {
  assert.equal(parseReceiptDate("2026-12-01", today), "2026-12-01");
  assert.equal(parseReceiptDate("12/24/2026", today), "2026-12-24"); // month first
  assert.equal(parseReceiptDate("31/02/2026", today), null);
  assert.equal(parseReceiptDate("01/01/2027", today), null); // future
  assert.equal(parseReceiptDate("16/04/19", today), "2026-12-25");
});
