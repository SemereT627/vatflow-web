import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/session";
import { findDuplicates, findMatch } from "@/lib/match";
import { loadNameDecisions, loadSaleableProducts } from "@/lib/products-server";
import type { UnmatchedName } from "@/lib/types";
import { DuplicateProduct, UnmatchedNameRow } from "@/components/name-review";

export default async function NamesPage() {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/sales");

  const supabase = await createClient();
  const [{ data, error }, products, decisions] = await Promise.all([
    supabase.rpc("unmatched_names"),
    loadSaleableProducts(session.shop.id),
    loadNameDecisions(session.shop.id),
  ]);
  if (error) throw new Error("Could not load item names.");
  const names = data as UnmatchedName[];
  const duplicates = findDuplicates(products, decisions);

  return (
    <div className="px-4 pt-2 pb-6 md:px-8">
      <h1 className="text-2xl font-medium tracking-tight">Item names</h1>
      <p className="mt-0.5 text-sm text-ink-soft">
        Names that may be misspelled. Decide once and VatFlow remembers it for the next receipt.
      </p>

      <section aria-labelledby="unmatched" className="mt-6">
        <h2 id="unmatched" className="text-base font-medium">Not matched to a product</h2>
        {names.length === 0 ? (
          <p className="mt-2 text-sm text-ink-soft">Every name on your receipts is matched.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {names.map((n) => {
              // A sale already has its unit, so only products sold in it can match.
              const options = n.unit_id ? products.filter((p) => p.unit_of_measure === n.unit_id) : products;
              return (
                <UnmatchedNameRow
                  key={`${n.name}|${n.unit_id}`}
                  item={n}
                  products={options.map(({ id, name }) => ({ id, name }))}
                  suggestedId={findMatch(n.name, options, decisions)?.product.id ?? null}
                />
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="duplicates" className="mt-8">
        <h2 id="duplicates" className="text-base font-medium">Products that look alike</h2>
        {duplicates.length === 0 ? (
          <p className="mt-2 text-sm text-ink-soft">No two products look like the same item.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {duplicates.map(([a, b]) => (
              <DuplicateProduct key={`${a.id}|${b.id}`} first={{ id: a.id, name: a.name }} second={{ id: b.id, name: b.name }} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
