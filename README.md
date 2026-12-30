# VatFlow

VatFlow is a ledger & VAT desk for small Ethiopian retailers. Sellers record sales on
receipts with VAT category (`G` — VAT applies, `S` — exempt/special), and admins get a
dashboard, product catalog, seller management, and Ministry-ready VAT exports — all with
dates shown in the Ethiopian calendar alongside Gregorian.

This is the web app. A companion Expo app ([vatflow-mobile](../vatflow-mobile)) lets
sellers record sales offline in the field and sync them here.

## Features

- **Dashboard** — gross sales, sales before VAT, VAT collected and receipts issued over a chosen
  range; this month's sales against its purchases; a sales trend, receipts waiting for review, top products, and the latest monthly
  journals to download as XLSX.
- **Sales** — record, search, and paginate sales; view full receipt detail in a popover;
  edit buyer details and sale date after the fact (amounts/VAT category/receipt number
  stay locked once recorded — void and re-record to fix those); void/restore a sale.
- **Products** — catalog with per-unit pricing, active/inactive status, and custom units
  of measure.
- **Purchases** (admin) — supplier receipts by month, and the TASS file of all of them. With
  items, a receipt is approved or rejected with a reason, and approving adds stock; without items
  it is only a VAT record. "Fill in from a photo" reads a receipt photo in the browser (tesseract.js, English
  and Amharic; nothing is uploaded or stored) and fills in the form for checking. The receipt
  layouts in `src/lib/receipt-parse.ts` are guesses until real samples are added to its tests.
- **Item names** (admin) — names on receipts that match no product, and products that look like
  duplicates. The admin decides once; the answer is remembered. Run
  `supabase/migrations/0006-name-matching.sql` after 0005, before deploying this.
- **Stock** (admin) — bought, sold, waiting and left per product, always calculated from the
  receipts. A sale that is short on stock is saved but held for review. Run
  `supabase/migrations/0005-purchases-stock.sql` before deploying this. Checks:
  `supabase/tests/stock.sql`, on a test database only.
- **Sellers** (admin) — manage seller accounts for the shop.
- **Reports** (admin) — preview every month's VAT journal on screen and download it as XLSX.
- **Auth** — Supabase-backed sessions, auto sign-out after 30 minutes of inactivity (with a 2-minute on-screen warning;
  skipped for 30 days when "Keep me signed in on this device" is ticked at the code step), and
  required two-step sign-in (authenticator app / TOTP) on the web: `/login` asks for the code
  right after the password, enrolling on first use. Admins reset a seller's authenticator from the Sellers page; an
  admin's own reset is `node --env-file=.env.local scripts/reset-mfa.mjs <email>`. Run
  `supabase/migrations/0001-mfa-admin-writes.sql` so admin writes need it in the DB too.
- **Mobile sync** — `/api/products` and `/api/sales/sync` authenticate the mobile app via
  a bearer token and keep both clients' VAT math and RLS scoping in one place.

- **Backups** — Vercel Cron (`vercel.json`, daily 00:00 UTC = 03:00 Addis) calls
  `/api/cron/backup` (`src/lib/backup.ts`): every table as one gzipped JSON in a private
  Vercel Blob store (`backups/`, kept 30 days), read back and row-count checked. It holds
  every shop's data, so only `OWNER_EMAILS` see `/admin/backups` (list, "Back up now",
  download, stale warning after 36 h) — never a shop's admins. Auth accounts aren't included. Add new tables to `BACKUP_TABLES`, parents first.

## Tech stack

Next.js 16 (App Router, Turbopack) · React 19 · Supabase (Postgres + Auth) · Tailwind CSS 4
· TanStack Query · react-hook-form + zod · Recharts-free hand-rolled SVG charts

## Getting started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the env example and fill in your Supabase project's values:

   ```bash
   cp .env.local.example .env.local
   ```

   | Variable | Description |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon/public key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Service-role key — server-only, needed to create seller accounts. Never expose to the client. |
   | `BLOB_READ_WRITE_TOKEN` | Private Vercel Blob store for nightly backups — set by connecting the store to the project in Vercel. Production only. |
   | `CRON_SECRET` | Random secret Vercel Cron sends as a Bearer token to `/api/cron/backup`. Production only. |
   | `OWNER_EMAILS` | Comma-separated emails of VatFlow's owners — only they get the Backups page (backups hold every shop's data). |

3. Apply the schema in `supabase/schema.sql` to your Supabase project (SQL editor or CLI).

4. Run the dev server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## Try it locally

A full test copy on your own computer, separate from the live database. Needs Docker.

```bash
pnpm dlx --allow-build=supabase supabase start -x realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
```

Put the URL and keys it prints in `.env.local`, then:

```bash
node --env-file=.env.local scripts/local-demo.mjs   # demo shop, admin, seller, products
pnpm dev --port 3100
```

`supabase stop` (same `pnpm dlx` prefix) stops it and keeps the data; add `--no-backup` to erase it.

## Scripts

- `npm run dev` — start the dev server (Turbopack)
- `npm run build` — production build
- `npm run start` — serve the production build
- `npm run lint` — ESLint
- `npm test` — checks for name matching and receipt reading

## Project structure

```text
src/app/              Routes — dashboard, sales, admin/{products,sellers,reports,settings}
src/app/actions/      Server actions (sales, products, sellers, units, shop)
src/app/api/          Bearer-token API routes consumed by vatflow-mobile
src/components/       UI components
src/lib/              Supabase clients, session/profile helpers, VAT math, Ethiopian
                       calendar conversion, query helpers
src/proxy.ts           Auth guard + inactivity-based session expiry (Next.js "proxy",
                       the renamed middleware convention in this Next.js version)
supabase/schema.sql    Database schema
```
