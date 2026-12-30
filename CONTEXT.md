# VatFlow

Point-of-sale VAT recording system for Ethiopian retail shops. Sellers record sales on mobile; admins manage catalog and reporting on web.

## Language

**Machine Code**:
The sequence number a shop's physical VAT-registration machine assigned to a product when it was registered. Persisted per product, unique per shop, entered/backfilled by the admin — not derived from `created_at` or any in-app ordering.
_Avoid_: Machine No (retired — was a computed, non-persisted placeholder based on row order before real machine data was available)

**Product**:
A catalog entry (name, default price, unit, Machine Code) that acts as a _template_ for sales — not a locked source of truth. Editing a Product's name or price never changes sale items already recorded under it.

**Sale Item**:
A line on a Sale, linked to a Product via `product_id`, but carrying its own `description` and `unit_price` captured at the moment of sale (both columns already existed in the schema for this purpose). Defaults from the linked Product when the line is created, then freely editable by the seller (free-market pricing, naming drift over the years). Reporting and VAT export always use the Sale Item's own `description`/`unit_price`, never the Product's current values.

**Backfill Import**:
The same sale-recording form (see Sale Item), opened from a second "Import" entry point, for reconciling sales already made this month before VatFlow recorded them (e.g. from the machine's own paper/Excel report), so the current month's reporting is complete. Scoped to the current month only — not a historical data migration. No separate mechanism: manual Product picker, editable `description`/`unit_price` per row, required receipt number and date, optional MRC number — identical to normal Sale entry.
_Avoid_: Historical import, data migration (this is not that — years of pre-VatFlow data are explicitly out of scope)

**Late receipt**:
A Sale that reached VatFlow on a later day than its `sale_date`. One recorded by a seller always waits for an admin, on the web too, and is marked with how late it came. An admin's own needs no approval.

**MRC**:
The 10-character registration code of a VAT sales machine. The shop's own is in Shop settings and applies to every sale without one of its own; a Purchase carries its supplier's.
_Avoid_: Machine Code (that is a product's number inside the machine)

**Sales target**:
What the shop bought this Ethiopian month (approved Purchases, before VAT), shown on the dashboard beside what it sold. A comparison only: it never changes a Sale, the stock or a TASS file.

**TASS file**:
A monthly `.xls` for the Ministry of Revenues' TASS site: one for sales with a buyer TIN, one for Purchases. Separate from the monthly journal. Formats live in `src/lib/tass.ts`; check them with `node scripts/check-tass.mjs`.

**Purchase**:
A receipt a supplier issued to the shop, recorded by an admin: seller TIN, receipt number, date, MRC, amount before VAT and VAT, and the items bought. With items it is pending until an admin approves it, or rejects it with a reason; only approved Purchases add stock, but every one goes in the TASS file, so delete a wrong one. Without items it is only a VAT record: approved as it is, never in stock. Item costs are kept as printed, with a flag for whether they include VAT; the amount before VAT never includes it.
_Avoid_: Import (that is Backfill Import, which records sales)

**Tracked Product**:
A Product with a `stock_from` date, set when its first Purchase is approved (to the day that receipt was entered) or its first Stock Correction is made. Only sales dated from then on count. Products without it sell freely.

**Left / Available**:
Left = approved purchases + Stock Corrections - approved sales. Available = Left - sales still waiting for review. Both are calculated on every read and never stored.

**Stock Correction**:
An added or removed quantity with a reason (shelf stock from before tracking, damage, loss, return). Never edited; a mistake is fixed by another correction.

**Name Decision**:
An admin's answer to "is this name on a receipt the same item as this Product?". "Same" links that spelling to the Product from then on; "different" stops the pair being suggested. Look-alikes are only ever suggested, never linked without a decision. An exact name needs none.

**Joined Product**:
A duplicate Product merged into another (`merged_into`). Its sales, purchases and stock count as the kept Product's, it can't be sold or reactivated, and past receipts keep the name printed on them.
