"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MoreVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { deletePurchase, savePurchase } from "@/app/actions/purchases";
import { purchaseSchema, type PurchaseInput } from "@/lib/purchases";
import { formatEthiopianDate, gregorianToEthiopian } from "@/lib/ethiopian";
import { addisTodayIso, formatMoney } from "@/lib/utils";
import { calcLine } from "@/lib/vat";
import type { Purchase } from "@/lib/types";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const FAILED = "Couldn't reach the server. Try again.";

export function AddPurchase({ vatRate }: { vatRate: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus />
        Add purchase
      </Button>
      {open && <PurchaseDialog vatRate={vatRate} onClose={() => setOpen(false)} />}
    </>
  );
}

export function PurchaseActions({ purchase, vatRate }: { purchase: Purchase; vatRate: number }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setPending(true);
    setError(null);
    const result = await deletePurchase(purchase.id).catch(() => ({ error: FAILED }));
    setPending(false);
    setConfirming(false);
    if (result) setError(result.error);
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon" title="Actions" aria-label={`Actions for receipt ${purchase.receipt_number}`}>
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(true)}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {error && <p className="text-xs font-medium text-critical">{error}</p>}
      {editing && <PurchaseDialog purchase={purchase} vatRate={vatRate} onClose={() => setEditing(false)} />}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete receipt ${purchase.receipt_number}?`}
        description="This can't be undone. It only removes the purchase from VatFlow, not from TASS."
        confirmLabel="Delete"
        pendingLabel="Deleting…"
        pending={pending}
        destructive
        onConfirm={handleDelete}
      />
    </div>
  );
}

function PurchaseDialog({ purchase, vatRate, onClose }: { purchase?: Purchase; vatRate: number; onClose: () => void }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const form = useForm<PurchaseInput>({
    resolver: zodResolver(purchaseSchema),
    defaultValues: {
      seller_tin: purchase?.seller_tin ?? "",
      seller_name: purchase?.seller_name ?? "",
      receipt_number: purchase?.receipt_number ?? "",
      receipt_date: purchase?.receipt_date ?? addisTodayIso(),
      mrc_number: purchase?.mrc_number ?? "",
      amount_before_vat: purchase ? String(purchase.amount_before_vat) : "",
      vat: purchase ? String(purchase.vat) : "",
    },
  });
  const [amountText, vatText] = useWatch({ control: form.control, name: ["amount_before_vat", "vat"] });
  const amount = Number(amountText) || 0;
  const usualVat = calcLine(1, amount, vatRate).vat;
  const vat = vatText.trim() === "" ? usualVat : Number(vatText) || 0;

  async function onSubmit(values: PurchaseInput) {
    setServerError(null);
    const result = await savePurchase(purchase?.id ?? null, values).catch(() => ({ error: FAILED }));
    if (result) return setServerError(result.error);
    onClose();
    // Show the month the receipt belongs to, or it would seem lost.
    const { year, month } = gregorianToEthiopian(values.receipt_date);
    router.push(`/admin/purchases?month=${year}-${month}`, { scroll: false });
  }

  const text = (name: keyof PurchaseInput, label: string, props: React.ComponentProps<typeof Input> = {}, hint?: string) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input {...props} {...field} />
          </FormControl>
          {hint && <p className="text-xs text-ink-soft">{hint}</p>}
          <FormMessage />
        </FormItem>
      )}
    />
  );
  const date = useWatch({ control: form.control, name: "receipt_date" });

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{purchase ? "Edit purchase" : "Add purchase"}</DialogTitle>
          <DialogDescription>Copy the supplier&apos;s receipt exactly as printed.</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
              {text("seller_tin", "Seller TIN", { inputMode: "numeric", maxLength: 10, placeholder: "0012345678" })}
              {text("seller_name", "Seller name (optional)")}
              {text("receipt_number", "Receipt number", { placeholder: "FS00000123" })}
              {text("receipt_date", "Receipt date", { type: "date", max: addisTodayIso() }, date && `${formatEthiopianDate(date)} E.C.`)}
              {text("mrc_number", "MRC", { maxLength: 10, placeholder: "ABC0012345" }, "Leave empty for a handwritten receipt.")}
              {text("amount_before_vat", "Amount before VAT", { type: "number", step: "any", min: "0" })}
              {text("vat", "VAT", { type: "number", step: "any", min: "0", placeholder: usualVat.toFixed(2) }, `Empty means ${+(vatRate * 100).toFixed(2)}%.`)}
            </div>

            <div className="flex items-center justify-between rounded-lg bg-surface-2 px-4 py-3 text-sm">
              <span className="font-medium text-ink-soft">Total (incl. VAT)</span>
              <span className="num text-base font-medium">{formatMoney(amount + vat)} ETB</span>
            </div>

            {serverError && <p role="alert" className="text-sm text-critical">{serverError}</p>}

            <DialogFooter>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? "Saving…" : purchase ? "Save changes" : "Add purchase"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
