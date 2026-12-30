"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { approvePurchase, deletePurchase, rejectPurchase, type ActionResult } from "@/app/actions/purchases";
import { Pill, type Tone } from "@/components/board";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PurchaseDialog, type PurchaseFormContext } from "@/components/purchase-form";
import type { Purchase } from "@/lib/types";
import { formatEthiopianDate } from "@/lib/ethiopian";
import { formatGregorianDate, formatMoney } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const STATUS: Record<Purchase["status"], { label: string; tone: Tone }> = {
  pending: { label: "Waiting", tone: "orange" },
  approved: { label: "Approved", tone: "green" },
  rejected: { label: "Rejected", tone: "red" },
};

export function PurchasesTable({ purchases, monthTitle, form }: { purchases: Purchase[]; monthTitle: string; form: PurchaseFormContext }) {
  const [editing, setEditing] = useState<Purchase | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const current = purchases.find((p) => p.id === openId);

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Receipt</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Seller</TableHead>
            <TableHead>MRC</TableHead>
            <TableHead className="text-right">Items</TableHead>
            <TableHead className="text-right">Before VAT</TableHead>
            <TableHead className="text-right">VAT</TableHead>
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {purchases.map((p) => (
            <TableRow key={p.id} className="cursor-pointer" onClick={() => setOpenId(p.id)}>
              <TableCell>
                <button type="button" className="font-medium hover:underline" onClick={() => setOpenId(p.id)}>
                  {p.receipt_number}
                </button>
              </TableCell>
              <TableCell>
                <Pill tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Pill>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {formatEthiopianDate(p.receipt_date)}
                <span className="block text-xs text-ink-soft">{formatGregorianDate(p.receipt_date)}</span>
              </TableCell>
              <TableCell>
                {p.seller_name ?? "—"}
                <span className="block text-xs text-ink-soft tabular-nums">TIN {p.seller_tin}</span>
              </TableCell>
              <TableCell className="text-ink-soft">{p.mrc_number ?? "—"}</TableCell>
              <TableCell className="num text-right">{p.purchase_items.length || "—"}</TableCell>
              <TableCell className="num text-right">{formatMoney(p.amount_before_vat)}</TableCell>
              <TableCell className="num text-right">{formatMoney(p.vat)}</TableCell>
              <TableCell className="num text-right font-medium">{formatMoney(p.amount_before_vat + p.vat)}</TableCell>
            </TableRow>
          ))}
          {purchases.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={9} className="py-20 text-center text-sm text-ink-soft">
                No purchases in {monthTitle}.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <Dialog open={!!current} onOpenChange={(open) => !open && setOpenId(null)}>
        <DialogContent className="max-w-xl">
          {current && <PurchaseDetail key={current.id} purchase={current} onDone={() => setOpenId(null)} onEdit={() => { setOpenId(null); setEditing(current); }} />}
        </DialogContent>
      </Dialog>
      {editing && <PurchaseDialog {...form} purchase={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function PurchaseDetail({ purchase, onDone, onEdit }: { purchase: Purchase; onDone: () => void; onEdit: () => void }) {
  const router = useRouter();
  const [rejecting, setRejecting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unmatched = purchase.status === "pending" && purchase.purchase_items.some((i) => !i.products);

  const hasItems = purchase.purchase_items.length > 0;
  // Approved stock is locked: it is rejected with a reason, never edited or deleted.
  const locked = purchase.status === "approved" && hasItems;

  async function run(action: () => Promise<ActionResult>) {
    setSaving(true);
    setError(null);
    try {
      const result = await action();
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
      onDone();
    } catch {
      setError("Couldn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Purchase {purchase.receipt_number}</DialogTitle>
        <DialogDescription>
          {purchase.seller_name && `${purchase.seller_name} · `}TIN {purchase.seller_tin} · {formatEthiopianDate(purchase.receipt_date)} E.C. ·{" "}
          {STATUS[purchase.status].label}
        </DialogDescription>
      </DialogHeader>

      {purchase.status === "rejected" && purchase.review_note && (
        <p className="rounded-lg border border-critical/30 bg-critical-bg px-3 py-2.5 text-sm">
          <span className="font-medium text-critical">Rejected: </span>
          {purchase.review_note}
        </p>
      )}

      {hasItems ? (
        <div className="rounded-lg border border-line">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead className="text-right">Cost each</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchase.purchase_items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="whitespace-normal">
                    {item.products?.name ?? <span className="text-warn">Not matched yet</span>}
                    {item.description !== item.products?.name && (
                      <span className="block text-xs text-ink-soft">On receipt: {item.description}</span>
                    )}
                  </TableCell>
                  <TableCell className="num text-right">
                    {item.quantity} {item.products?.units?.short_code ?? ""}
                  </TableCell>
                  <TableCell className="num text-right">{formatMoney(item.unit_cost)}</TableCell>
                  <TableCell className="num text-right">{formatMoney(item.quantity * item.unit_cost)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="text-sm text-ink-soft">No items: recorded for its VAT only, so it doesn&apos;t change stock. Edit it to add items.</p>
      )}
      <p className="text-right text-sm text-ink-soft">
        {hasItems && <>Item costs {purchase.prices_include_vat ? "include" : "don't include"} VAT. </>}
        Before VAT <span className="num font-medium text-foreground">{formatMoney(purchase.amount_before_vat)}</span> · VAT{" "}
        <span className="num font-medium text-foreground">{formatMoney(purchase.vat)}</span> · Total{" "}
        <span className="num font-medium text-foreground">{formatMoney(purchase.amount_before_vat + purchase.vat)} ETB</span>
      </p>

      {unmatched && (
        <p className="rounded-lg bg-warn-bg px-3 py-2.5 text-sm">
          Some names aren&apos;t matched to a product.{" "}
          <Link href="/admin/names" className="font-medium underline">Match them</Link> to approve this purchase.
        </p>
      )}

      {rejecting && (
        <div>
          <label htmlFor="purchase-note" className="mb-1.5 block text-xs font-medium">
            Why is this purchase wrong?
          </label>
          <textarea
            id="purchase-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            autoFocus
            className="w-full rounded-lg border border-ink-faint/30 bg-background px-3 py-2 text-sm outline-none focus-visible:border-brand-strong"
          />
          {purchase.status === "approved" && (
            <p className="mt-1.5 text-sm text-warn">
              This takes its items back out of stock. If some were already sold, the stock will show below zero.
            </p>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm font-medium text-critical">{error}</p>}

      <div className="flex flex-wrap justify-end gap-2">
        {rejecting ? (
          <>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setRejecting(false)}>Cancel</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={saving || !note.trim()}
              onClick={() => run(() => rejectPurchase(purchase.id, note))}
            >
              Reject purchase
            </Button>
          </>
        ) : (
          <>
            {!locked && <Button type="button" variant="outline" disabled={saving} onClick={() => setConfirming(true)}>Delete</Button>}
            {!locked && purchase.status !== "rejected" && (
              <Button type="button" variant="outline" disabled={saving} onClick={onEdit}>Edit</Button>
            )}
            {hasItems && purchase.status !== "rejected" && (
              <Button type="button" variant="outline" disabled={saving} onClick={() => setRejecting(true)}>Reject</Button>
            )}
            {purchase.status === "pending" && (
              <Button type="button" disabled={saving || unmatched} onClick={() => run(() => approvePurchase(purchase.id))}>
                {saving ? "Saving…" : "Approve"}
              </Button>
            )}
          </>
        )}
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete receipt ${purchase.receipt_number}?`}
        description="This can't be undone. It only removes the purchase from VatFlow, not from TASS."
        confirmLabel="Delete"
        pendingLabel="Deleting…"
        pending={saving}
        destructive
        onConfirm={() => run(() => deletePurchase(purchase.id)).then(() => setConfirming(false))}
      />
    </>
  );
}
