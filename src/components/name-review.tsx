"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { keepNamesApart, matchName, mergeProducts, type ActionResult } from "@/app/actions/purchases";
import type { Named } from "@/lib/match";
import type { UnmatchedName } from "@/lib/types";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function useAction() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<ActionResult>) {
    setSaving(true);
    setError(null);
    try {
      const result = await action();
      setError(result.error);
      if (!result.error) router.refresh();
    } catch {
      setError("Couldn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }
  return { saving, error, run };
}

const receipts = (count: number, kind: string) => `${count} ${kind} line${count === 1 ? "" : "s"}`;

export function UnmatchedNameRow({
  item,
  products,
  suggestedId,
}: {
  item: UnmatchedName;
  products: Named[];
  suggestedId: string | null;
}) {
  const { saving, error, run } = useAction();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const productId = chosenId ?? suggestedId ?? "";
  const suggested = productId === suggestedId ? products.find((p) => p.id === suggestedId) : undefined;
  const where = [
    item.on_purchases > 0 && receipts(item.on_purchases, "purchase"),
    item.on_sales > 0 && receipts(item.on_sales, "sale"),
  ].filter(Boolean);

  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-48 flex-1">
          <p className="font-medium">{item.name}</p>
          <p className="text-xs text-ink-soft">
            On {where.join(" and ")}
            {item.unit && ` · sold in ${item.unit}`}
            {suggested && ` · looks like ${suggested.name}`}
          </p>
        </div>
        <div className="w-full sm:w-56">
          <Select value={productId} onValueChange={setChosenId}>
            <SelectTrigger aria-label={`Product for ${item.name}`}>
              <SelectValue placeholder="Choose a product…" />
            </SelectTrigger>
            <SelectContent>
              {products.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex gap-2">
          <Button type="button" disabled={saving || !productId} onClick={() => run(() => matchName(item.name, productId))}>
            Same item
          </Button>
          {suggested ? (
            <Button type="button" variant="outline" disabled={saving} onClick={() => run(() => keepNamesApart(item.name, suggested.id))}>
              Different
            </Button>
          ) : (
            // A purchase line always needs a product before approval, so it can't be dismissed.
            item.on_purchases === 0 && (
              <Button type="button" variant="outline" disabled={saving} onClick={() => run(() => keepNamesApart(item.name, null))}>
                Not a stock item
              </Button>
            )
          )}
        </div>
      </div>
      {products.length === 0 && (
        <p className="mt-2 text-sm text-ink-soft">No product uses this unit. Add one on the Products page first.</p>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-critical">{error}</p>}
    </li>
  );
}

export function DuplicateProduct({ first, second }: { first: Named; second: Named }) {
  const { saving, error, run } = useAction();
  const [keep, setKeep] = useState<Named | null>(null);
  const drop = keep?.id === first.id ? second : first;

  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-48 flex-1 font-medium">
          {first.name} <span className="font-normal text-ink-faint">and</span> {second.name}
        </p>
        <div className="flex flex-wrap gap-2">
          {[first, second].map((p) => (
            <Button key={p.id} type="button" disabled={saving} onClick={() => setKeep(p)}>
              Same, keep {p.name}
            </Button>
          ))}
          <Button type="button" variant="outline" disabled={saving} onClick={() => run(() => keepNamesApart(first.name, second.id))}>
            Different
          </Button>
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-critical">{error}</p>}
      <ConfirmDialog
        open={keep !== null}
        onOpenChange={(open) => !open && setKeep(null)}
        title={`Join ${drop.name} into ${keep?.name ?? ""}?`}
        description={`All stock, purchases and sales of ${drop.name} will count as ${keep?.name ?? ""}, and ${drop.name} can no longer be sold. Receipts keep the name printed on them. This can't be undone.`}
        confirmLabel="Join products"
        pendingLabel="Joining…"
        pending={saving}
        onConfirm={async () => {
          if (keep) await run(() => mergeProducts(keep.id, drop.id));
          setKeep(null);
        }}
      />
    </li>
  );
}
