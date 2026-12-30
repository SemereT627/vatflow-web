# Name matching and receipt scanning (stages 2 and 3): design

Status: built on the owner's instruction to guess the receipt format and not wait.
Follows `2026-12-23-purchase-stock-design.md`.

## Stage 2: name matching

- A name on a receipt is compared with the products: small spelling differences,
  word order, spacing and Amharic letters that sound the same are allowed for.
  Different numbers ("20mm", "25mm") are never the same item.
- An exact name, or one decided before, is linked by itself. A look-alike is only
  suggested. The admin answers "Same item", "Different" or "Not a stock item" on
  the Item names page, and the answer is remembered.
- Approving a purchase also remembers how that supplier spells each item.
- Sales typed without a product are linked the same way before the stock check, so
  a misspelling can't slip past it. Only lines in the product's own unit are linked.
- Two products that are one item can be joined. This can't be undone, so it asks
  first. Phones that still send the old product are redirected to the kept one.
- The VAT report is unchanged: receipts keep their printed names and prices.

## Stage 3: scanning

- "Fill in from a photo" on the purchase form reads the photo in the browser and
  fills in the form. The admin checks it beside the photo and saves as usual.
- **Chosen:** tesseract.js in the browser. Free, no key, and receipts stay on the
  device. Weak on handwriting and poor photos.
- **Alternative:** an AI vision service. Better on bad photos and handwriting, but
  costs money per receipt and sends supplier data to another company.
- If the items don't add up to the printed total, the form says so.
- "PC in each" turns bought cartons into pieces: 5 cartons of 24 add 120.

## Guesses to check against the real samples

- Layouts: fiscal machine slip ("10 x 150.00" above or below the name) and printed
  invoice table (description, unit, quantity, unit price, total).
- Receipt number is the FS number, otherwise the invoice or receipt number.
- Dates are day first. A year 6 or more behind the current one is Ethiopian.
- Discounts and VAT printed per line aren't handled yet.

When samples arrive, add the text of each to `src/lib/receipt.test.mjs` and adjust
`src/lib/receipt-parse.ts`. Photos aren't stored, and PDFs aren't read.
