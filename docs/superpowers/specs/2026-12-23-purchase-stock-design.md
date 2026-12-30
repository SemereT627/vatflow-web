# Purchases and stock (stage 1): design

Status: approved. Branch: `feat/purchase-stock`.

## Intent

The shop records what it sells but not what it buys, so nothing shows whether a
sale is backed by a purchase or what is still on the shelf. Admins will record
purchase receipts, each item will carry a bought quantity and cost, and sales will
reduce it. What is sold must not pass what was bought.

Stages, each with its own design:

1. **Purchases and stock** (this document), with receipts typed in by hand.
2. **Smart matching** of misspelled item names, with an admin page to decide.
3. **Scanning** receipts, with guessed layouts until the sample receipts arrive.

Stages 2 and 3 are in `2026-12-25-matching-scanning-design.md`.

## Decided with the owner

- Stock is calculated from records, never saved as a running number.
- An item's stock starts on the day its first purchase receipt is entered.
  Items with no purchase receipt sell exactly as they do today.
- A purchase receipt can be entered only once.
- An admin approves a purchase receipt or rejects it with a reason. Only approved
  receipts add stock.
- Stock goes down when a sale is approved.

## Defaults chosen while building

- Only admins enter and see purchases, because they show cost prices.
- An approved purchase can later be rejected with a reason, which removes its
  stock. If items were already sold, the page warns first and then shows the item
  below zero.
- A rejected receipt can be entered again correctly.
- A sale that is short on stock is saved and flagged, never blocked: the customer
  may already have the receipt, so the VAT report needs it. It waits for review and
  can't be approved until stock covers it.
- Admins can correct stock with a reason: damaged, lost, returned, or old stock
  already on the shelf.
- Stage 1 quantities are entered in the product's own unit. Carton-to-piece
  conversion is designed once the sample receipts show how suppliers write it.

## Not in this stage

Scanning, photos, name matching, profit reports, carton conversion, changes to the
phone app, and changes to the VAT report.

## How stock is worked out

For each tracked product:

| Figure | Meaning |
| --- | --- |
| Bought | Quantity on approved purchases |
| Adjusted | Sum of stock corrections, plus or minus |
| Sold | Quantity on approved sales that aren't voided |
| Waiting | Quantity on pending or rejected sales that aren't voided |
| Left | Bought + Adjusted - Sold |
| Available | Left - Waiting |

Only sales with `sale_date >= products.stock_from` count.

| Action | Check |
| --- | --- |
| Record a website sale | If it doesn't fit in Available, it is saved as pending |
| Sync or resubmit a phone sale | None, it goes to Waiting |
| Approve a phone sale | Quantity must fit in Left |
| Void a sale | None, the stock returns by itself |
| Restore an approved sale | If it doesn't fit in Available, it comes back as pending |

Left can still go below zero if an approved purchase is rejected or a sale's date
is edited. Those items are highlighted on the Stock page.

Error text names the item and the fix: "Not enough stock. Adhesive: 10
needed, 3 available. Add the missing purchase or correct the stock first."

## Database: `supabase/migrations/0005-purchases-stock.sql`

Mirrored in `supabase/schema.sql`.

- `products.stock_from date`, null means not tracked. Set to the entry date (Addis
  Ababa) of the first approved purchase, or the date of the first correction.
  Cleared if that purchase is rejected and nothing else backs the item.
- `purchases`: shop, supplier name, supplier TIN, receipt number, purchase date,
  `prices_include_vat`, status (`pending`, `approved`, `rejected`), review note,
  reviewer and time, creator and time.
  - Unique per shop on supplier (TIN, or lower-case name if there is no TIN) and
    receipt number, ignoring rejected receipts.
- `purchase_items`: purchase, product, description as printed, quantity (> 0),
  unit cost as printed (>= 0). Product may be empty while pending, but every line
  needs one before approval. Stage 2 relies on this.
- `stock_adjustments`: shop, product, quantity (not zero), reason, creator, time.
  Never edited; a mistake is fixed by another correction.
- Row level security on all three: own shop, admins only, two-step sign-in.
- Purchases are written through functions, in one transaction, like `create_sale`.
- `product_stock()` returns the figures above for the caller's shop. Sellers may
  call it. It never returns costs.
- One shared stock check locks the product rows in id order before reading, so two
  sellers can't both take the last item. `create_sale` calls it after inserting
  the lines; a trigger on `sales` calls it on approval and restore, so no update
  path can skip it.
- A tracked product's unit can't be changed, since old quantities would change
  meaning.

## Screens

**Purchases** (admin): list with status, New purchase form, and detail view with
Approve and Reject.

**Stock** (admin):

```
Item        Bought  Adjusted  Sold  Waiting  Left  Available
Adhesive       150        -2    20       10   128        118   [Correct stock]
```

**Sale form**: shows the available quantity beside each tracked item.

Both pages join the admin navigation and reuse the existing table, form and dialog
components. Dates show the Ethiopian date beside the Gregorian one, as in the sale
form.

## Other code touched

- `src/lib/backup.ts`: add the three tables to `BACKUP_TABLES`, parents first.
- `src/app/actions/sales.ts`: show the stock message when approve or restore fails.
- `src/app/actions/products.ts`: a product with purchases or corrections can't be
  deleted, with a clear message.
- `README.md` and `CONTEXT.md`: describe purchases, stock and the new terms.

## Approaches considered

- **A. Calculate from records (chosen).** Voids, restores and corrected receipts
  fix the stock by themselves. Costs a little more work per check.
- **B. Save a running number per product.** Simplest to read, but one missed
  update makes it wrong with no trace.
- **C. Tie each sale to a purchase batch.** Exact profit per item, but far more
  work. Still possible later, because costs are saved.

## Checking it works

A SQL script, `supabase/tests/stock.sql`, runs in a transaction that is rolled
back. It covers every row of the check table, duplicate receipts, untracked items,
sales dated before `stock_from`, and one shop being unable to see another's data.
Two sellers taking the last item is checked with two parallel sessions.

It must run on a test database, never the office's live one.

## Going live

The migration only adds things, and nothing is tracked until the first purchase
is approved, so current sales and reports carry on unchanged. Run the migration
before deploying the code.
