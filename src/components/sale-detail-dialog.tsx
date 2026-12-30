"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { approveSale, rejectSale } from "@/app/actions/sales";
import { Button } from "@/components/ui/button";
import { formatEthiopianDate } from "@/lib/ethiopian";
import { formatMoney, lateBy } from "@/lib/utils";
import { SALES_QUERY_PREFIX, fetchSaleDetail, saleDetailKey } from "@/lib/sales-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export function SaleDetailDialog({
  isAdmin,
  saleId,
  open,
  onOpenChange,
}: {
  isAdmin: boolean;
  saleId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const detail = useQuery({
    queryKey: saleDetailKey(saleId ?? ""),
    queryFn: () => fetchSaleDetail(saleId as string),
    enabled: open && !!saleId,
  });

  const sale = detail.data;
  const late = sale ? lateBy(sale.sale_date, sale.created_at) : null;
  const totalAfterVat =
    sale?.sale_items.reduce((sum, item) => sum + item.value_after_vat, 0) ?? 0;
  const totalVat =
    sale?.sale_items.reduce((sum, item) => sum + item.vat, 0) ?? 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {sale ? `Receipt #${sale.vat_receipt_number}` : "Sale detail"}
          </DialogTitle>
          {sale && (
            <DialogDescription>
              {formatEthiopianDate(sale.sale_date)} ·{" "}
              {sale.client_id ? "Mobile" : "Web"}
              {sale.review_status === "pending" && " · Pending review"}
              {sale.review_status === "rejected" && " · Rejected"}
              {sale.voided_at && " · Voided"}
            </DialogDescription>
          )}
        </DialogHeader>

        {detail.isLoading && (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-soft">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading sale…
          </div>
        )}

        {detail.isError && (
          <p className="py-6 text-center text-sm text-critical">
            Could not load this sale. Try again.
          </p>
        )}

        {sale && (
          <div className="min-w-0 space-y-4">
            {sale.review_status === "rejected" && sale.review_note && (
              <div className="rounded-lg border border-critical/30 bg-critical-bg px-3 py-2.5 text-sm">
                <span className="font-medium text-critical">Sent back to the seller: </span>
                {sale.review_note}
              </div>
            )}
            {late && sale.review_status === "pending" && (
              <p className="rounded-lg bg-warn-bg px-3 py-2.5 text-sm">
                This receipt arrived {late} after its date. Check the date on the paper receipt before approving.
              </p>
            )}
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm [&>div]:min-w-0">
              <Field
                label="Buyer"
                value={sale.buyer_name ?? "Walk-in customer"}
              />
              <Field label="Buyer TIN" value={sale.buyer_tin ?? "—"} />
              <Field label="MRC number" value={sale.mrc_number ?? "—"} />
              <Field
                label="VAT category"
                value={
                  sale.vat_category === "G"
                    ? "G — VAT applies"
                    : "S — Exempt/special"
                }
              />
              <Field label="Seller" value={sale.seller_name ?? "—"} />
              {sale.voided_at && (
                <Field label="Void reason" value={sale.voided_reason ?? "—"} />
              )}
            </div>

            <div className="min-w-0 overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-120 text-sm">
                <thead className="border-b border-line bg-surface-2">
                  <tr className="text-left text-xs font-medium text-ink-faint">
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Price</th>
                    <th className="px-3 py-2 text-right">VAT</th>
                    <th className="px-3 py-2 text-right">After VAT</th>
                  </tr>
                </thead>
                <tbody>
                  {sale.sale_items.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b border-line last:border-0"
                    >
                      <td className="px-3 py-2">{item.description}</td>
                      <td className="num px-3 py-2 text-right">
                        {item.quantity} {item.units?.short_code ?? ""}
                      </td>
                      <td className="num px-3 py-2 text-right">
                        {formatMoney(item.unit_price)}
                      </td>
                      <td className="num px-3 py-2 text-right">
                        {formatMoney(item.vat)}
                      </td>
                      <td className="num px-3 py-2 text-right font-medium">
                        {formatMoney(item.value_after_vat)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 text-sm">
              <span className="text-ink-soft">
                VAT collected:{" "}
                <span className="num font-medium text-foreground">
                  {formatMoney(totalVat)} ETB
                </span>
              </span>
              <span className="text-ink-soft">
                Total:{" "}
                <span className="num font-medium text-foreground">
                  {formatMoney(totalAfterVat)} ETB
                </span>
              </span>
            </div>

            {isAdmin && sale.review_status === "pending" && !sale.voided_at && (
              <ReviewPanel saleId={sale.id} isMobile={!!sale.client_id} onDone={() => onOpenChange(false)} />
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-ink-faint">
        {label}
      </p>
      <p className="wrap-break-word font-medium">{value}</p>
    </div>
  );
}

/**
 * Approve a seller's mobile receipt, or send it back with a note the seller
 * sees in the app. The admin reviews the lines above before deciding. A web
 * receipt is only here because stock was short; it can't be sent back, since
 * fixing and resubmitting exists only in the mobile app.
 */
function ReviewPanel({ saleId, isMobile, onDone }: { saleId: string; isMobile: boolean; onDone: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: "approve" | "reject") {
    setPending(kind);
    setError(null);
    try {
      if (kind === "approve") {
        const result = await approveSale(saleId);
        if (result.error) {
          setError(result.error);
          return;
        }
      } else await rejectSale(saleId, note);
      queryClient.invalidateQueries({ queryKey: SALES_QUERY_PREFIX });
      router.refresh();
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the review.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-line bg-background p-3">
      <p className="text-sm text-ink-soft">
        {isMobile
          ? "Recorded on VatFlow Mobile. Check the buyer and lines match the issued receipt."
          : "Recorded on the website and held because it is dated an earlier day, is short on stock, or uses a different unit. Check it against the paper receipt, fix the date or stock if needed, then approve. If the sale is wrong, void it."}
      </p>
      {rejecting && (
        <div className="space-y-1.5">
          <label htmlFor="review-note" className="text-xs font-medium">
            What should the seller fix?
          </label>
          <textarea
            id="review-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            autoFocus
            placeholder="e.g. Quantity on line 2 should be 12.5 m², not 125"
            className="w-full rounded-lg border border-ink-faint/30 bg-background px-3 py-2 text-sm outline-none focus-visible:border-brand-strong"
          />
        </div>
      )}
      {error && <p className="text-sm font-medium text-critical">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {rejecting ? (
          <>
            <Button type="button" variant="outline" disabled={!!pending} onClick={() => setRejecting(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!!pending || !note.trim()}
              onClick={() => run("reject")}
            >
              {pending === "reject" && <Loader2 className="h-4 w-4 animate-spin" />}
              Send back to seller
            </Button>
          </>
        ) : (
          <>
            {isMobile && (
              <Button type="button" variant="outline" disabled={!!pending} onClick={() => setRejecting(true)}>
                Reject
              </Button>
            )}
            <Button type="button" disabled={!!pending} onClick={() => run("approve")}>
              {pending === "approve" && <Loader2 className="h-4 w-4 animate-spin" />}
              Approve
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
