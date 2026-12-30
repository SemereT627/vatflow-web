"use client";

import { useEffect, useState, type ChangeEvent, type ComponentProps, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Camera, Plus, Trash2 } from "lucide-react";
import { savePurchase } from "@/app/actions/purchases";
import type { SaleableProduct } from "@/components/sale-form";
import { formatEthiopianDate, gregorianToEthiopian } from "@/lib/ethiopian";
import { findMatch, type NameDecision } from "@/lib/match";
import { purchaseSchema, type PurchaseInput } from "@/lib/purchases";
import { parseReceipt } from "@/lib/receipt-parse";
import { readReceiptPhoto } from "@/lib/scan";
import type { Purchase } from "@/lib/types";
import { addisTodayIso, formatMoney } from "@/lib/utils";
import { calcLine } from "@/lib/vat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Numbers stay as typed until saving. `pack` is how many of the product's unit one bought unit holds. */
type Line = { key: string; description: string; product_id: string; quantity: string; pack: string; unit_cost: string };

/** What the form needs besides the purchase itself. */
export type PurchaseFormContext = {
  products: SaleableProduct[];
  decisions: NameDecision[];
  shopTin: string | null;
  vatRate: number;
};
type Props = PurchaseFormContext & { purchase?: Purchase };
type Errors = Partial<Record<keyof PurchaseInput, string>>;

const LATER = "later"; // the select can't hold an empty value
const labelClass = "mb-1.5 block text-xs font-medium text-ink-soft";

const emptyLine = (): Line => ({
  key: crypto.randomUUID(),
  description: "",
  product_id: "",
  quantity: "",
  pack: "1",
  unit_cost: "",
});
const isBlank = (l: Line) => !l.description.trim() && !l.product_id && !l.quantity && !l.unit_cost;
const lineTotal = (l: Line) => (parseFloat(l.quantity) || 0) * (parseFloat(l.unit_cost) || 0);

/** A saved line is already in the product's own unit, so one bought unit holds 1. */
const savedLine = (i: Purchase["purchase_items"][number]): Line => ({
  key: i.id,
  description: i.description,
  product_id: i.product_id ?? "",
  quantity: String(i.quantity),
  pack: "1",
  unit_cost: String(i.unit_cost),
});

export function AddPurchase(props: PurchaseFormContext) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus />
        Add purchase
      </Button>
      {open && <PurchaseDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Mounted only while open, so it always starts fresh. */
export function PurchaseDialog({ onClose, ...props }: Props & { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{props.purchase ? "Edit purchase" : "Add purchase"}</DialogTitle>
          <DialogDescription>
            Copy the supplier&apos;s receipt exactly as printed. Its items are added to stock once you approve it.
          </DialogDescription>
        </DialogHeader>
        <PurchaseFields {...props} onDone={onClose} />
      </DialogContent>
    </Dialog>
  );
}

function PurchaseFields({ purchase, products, decisions, shopTin, vatRate, onDone }: Props & { onDone: () => void }) {
  const router = useRouter();
  const [seller, setSeller] = useState(purchase?.seller_name ?? "");
  const [tin, setTin] = useState(purchase?.seller_tin ?? "");
  const [receipt, setReceipt] = useState(purchase?.receipt_number ?? "");
  const [date, setDate] = useState(purchase?.receipt_date ?? addisTodayIso());
  const [mrc, setMrc] = useState(purchase?.mrc_number ?? "");
  const [amountText, setAmountText] = useState(purchase ? String(purchase.amount_before_vat) : "");
  const [vatText, setVatText] = useState(purchase ? String(purchase.vat) : "");
  const [includesVat, setIncludesVat] = useState(purchase?.prices_include_vat ?? false);
  const [lines, setLines] = useState<Line[]>(() =>
    purchase?.purchase_items.length ? purchase.purchase_items.map(savedLine) : [emptyLine()],
  );
  const [errors, setErrors] = useState<Errors>({});
  const [printedTotal, setPrintedTotal] = useState<number | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo);
  }, [photo]);

  // The same sums as save_purchase in the database.
  const total = calcLine(1, lines.reduce((sum, l) => sum + lineTotal(l), 0)).totalValue;
  const offBy = printedTotal === null ? 0 : total - printedTotal;
  const itemsAmount = includesVat ? calcLine(1, total / (1 + vatRate)).totalValue : total;
  const amount = amountText.trim() === "" ? itemsAmount : Number(amountText) || 0;
  const usualVat = includesVat && amountText.trim() === "" ? total - itemsAmount : calcLine(1, amount, vatRate).vat;
  const vat = vatText.trim() === "" ? usualVat : Number(vatText) || 0;

  const update = (key: string, change: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...change } : l)));

  /** Fills in the product only when it is certain; look-alikes are offered, never assumed. */
  function knownProduct(name: string): string {
    const match = findMatch(name, products, decisions);
    return match?.certain ? match.product.id : "";
  }

  async function onPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // so the same photo can be chosen again
    if (!file) return;
    setPhoto(URL.createObjectURL(file));
    setProgress(0);
    setScanNote(null);
    setError(null);
    try {
      const draft = parseReceipt(await readReceiptPhoto(file, setProgress), { ownTin: shopTin, today: addisTodayIso() });
      setSeller(draft.seller_name);
      setTin(draft.seller_tin);
      setReceipt(draft.receipt_number);
      // Blank when unreadable: today's date would look as if it had been read.
      setDate(draft.receipt_date ?? "");
      setMrc(draft.mrc_number);
      // Empty means worked out from the items just read.
      setAmountText("");
      setVatText("");
      setIncludesVat(draft.prices_include_vat ?? false);
      setPrintedTotal(draft.items.length > 0 ? draft.printed_total : null);
      setLines(
        draft.items.length > 0
          ? draft.items.map((i) => ({
              ...emptyLine(),
              description: i.description,
              product_id: knownProduct(i.description),
              quantity: String(i.quantity),
              unit_cost: String(i.unit_cost),
            }))
          : [emptyLine()],
      );
      setScanNote(
        draft.items.length > 0
          ? `Read ${draft.items.length} item${draft.items.length === 1 ? "" : "s"}. Check everything against the photo before saving.`
          : "No items could be read. Try a flatter, brighter photo, or type them in.",
      );
    } catch (err) {
      console.error("Receipt photo could not be read", err);
      setScanNote("This photo couldn't be read. Try a JPG or PNG photo, or type the receipt in.");
    } finally {
      setProgress(null);
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const items = lines.filter((l) => !isBlank(l)).map((l) => {
      const quantity = Math.round(parseFloat(l.quantity) * parseFloat(l.pack) * 1000) / 1000;
      return {
        product_id: l.product_id || null,
        description: l.description.trim(),
        quantity,
        // From the line's total, so rounding the quantity can't change what was paid.
        unit_cost: (parseFloat(l.quantity) * parseFloat(l.unit_cost)) / quantity,
      };
    });
    const input: PurchaseInput = {
      seller_tin: tin,
      seller_name: seller,
      receipt_number: receipt,
      receipt_date: date,
      mrc_number: mrc,
      amount_before_vat: amountText,
      vat: vatText,
      prices_include_vat: includesVat,
      items,
    };
    const parsed = purchaseSchema.safeParse(input);
    if (!parsed.success) {
      const found: Errors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof PurchaseInput;
        found[field] ??= issue.path.length > 1 ? `Item ${Number(issue.path[1]) + 1}: ${issue.message}` : issue.message;
      }
      setErrors(found);
      setError("Check the fields marked above.");
      return;
    }
    setErrors({});
    setSaving(true);
    setError(null);
    try {
      const result = await savePurchase(purchase?.id ?? null, input);
      if (result.error) {
        setError(result.error);
        return;
      }
      onDone();
      // Show the month the receipt belongs to, or it would seem lost.
      const { year, month } = gregorianToEthiopian(date);
      router.push(`/admin/purchases?month=${year}-${month}`, { scroll: false });
    } catch {
      setError("Couldn't save the purchase. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="rounded-xl border border-dashed border-line p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild variant="outline" className={progress !== null ? "pointer-events-none opacity-50" : "cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-strong"}>
            <label>
              <Camera />
              {photo ? "Use another photo" : "Fill in from a photo"}
              <input type="file" accept="image/*" className="sr-only" disabled={progress !== null} onChange={onPhoto} />
            </label>
          </Button>
          <p role="status" className="min-w-0 flex-1 text-sm text-ink-soft">
            {progress !== null
              ? `Reading the photo… ${progress}%`
              : (scanNote ?? "Optional. The photo is read on this device and isn't saved.")}
          </p>
        </div>
        {photo && (
          <div className="mt-3 max-h-72 overflow-auto rounded-lg border border-line">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local file, nothing to optimise */}
            <img src={photo} alt="The receipt you chose" className="w-full" />
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
        <Field id="seller_tin" label="Seller TIN" error={errors.seller_tin} inputMode="numeric" maxLength={10} placeholder="0012345678" value={tin} onChange={(e) => setTin(e.target.value)} />
        <Field id="seller_name" label="Seller name (optional)" error={errors.seller_name} maxLength={200} value={seller} onChange={(e) => setSeller(e.target.value)} />
        <Field id="receipt_number" label="Receipt number" error={errors.receipt_number} maxLength={50} placeholder="FS00000123" value={receipt} onChange={(e) => setReceipt(e.target.value)} />
        <Field id="receipt_date" label="Receipt date" error={errors.receipt_date} hint={date && `${formatEthiopianDate(date)} E.C.`} type="date" max={addisTodayIso()} value={date} onChange={(e) => setDate(e.target.value)} />
        <Field id="mrc_number" label="MRC" error={errors.mrc_number} hint="Leave empty for a handwritten receipt." maxLength={10} placeholder="ABC0012345" value={mrc} onChange={(e) => setMrc(e.target.value)} />
      </div>

      <fieldset className="space-y-3">
        <legend className="mb-1 text-sm font-medium">Items bought</legend>
        <p className="text-xs text-ink-soft">Leave empty for a receipt that isn&apos;t for stock, such as rent or transport.</p>
        {lines.map((line, i) => (
          <LineFields
            key={line.key}
            line={line}
            number={i + 1}
            products={products}
            decisions={decisions}
            onChange={(change) => update(line.key, change)}
            onNameDone={() => !line.product_id && update(line.key, { product_id: knownProduct(line.description) })}
            onRemove={() => setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== line.key) : [emptyLine()]))}
          />
        ))}
        <Button type="button" variant="outline" onClick={() => setLines((prev) => [...prev, emptyLine()])}>
          <Plus />
          Add item
        </Button>
        {errors.items && <p className="text-sm text-critical">{errors.items}</p>}
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={includesVat} onChange={(e) => setIncludesVat(e.target.checked)} />
        The costs on this receipt include VAT
      </label>

      {printedTotal !== null && Math.abs(offBy) > 0.5 && (
        <p className="text-sm text-warn">
          The items add up to {formatMoney(total)} ETB, but the photo says {formatMoney(printedTotal)} ETB. An item may be missing or read wrongly.
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
        <Field id="amount_before_vat" label="Amount before VAT" error={errors.amount_before_vat} hint="Empty means the sum of the items." type="number" step="any" min="0" placeholder={itemsAmount.toFixed(2)} value={amountText} onChange={(e) => setAmountText(e.target.value)} />
        <Field id="vat" label="VAT" error={errors.vat} hint={`Empty means ${+(vatRate * 100).toFixed(2)}%.`} type="number" step="any" min="0" placeholder={usualVat.toFixed(2)} value={vatText} onChange={(e) => setVatText(e.target.value)} />
      </div>
      {itemsAmount > 0 && Math.abs(amount - itemsAmount) > 0.5 && (
        <p className="text-sm text-warn">The items add up to {formatMoney(itemsAmount)} ETB before VAT, not {formatMoney(amount)} ETB.</p>
      )}

      <div className="flex items-center justify-between rounded-lg bg-surface-2 px-4 py-3 text-sm">
        <span className="font-medium text-ink-soft">Total (incl. VAT)</span>
        <span className="num text-base font-medium">{formatMoney(amount + vat)} ETB</span>
      </div>

      {error && <p role="alert" className="text-sm text-critical">{error}</p>}

      <DialogFooter>
        <Button type="submit" disabled={saving || progress !== null}>
          {saving ? "Saving…" : purchase ? "Save changes" : "Add purchase"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Field({ id, label, error, hint, ...input }: ComponentProps<typeof Input> & { id: string; label: string; error?: string; hint?: string }) {
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={`purchase-${id}`} className={labelClass}>{label}</label>
      <Input {...input} id={`purchase-${id}`} aria-invalid={!!error} aria-describedby={note ? `purchase-${id}-note` : undefined} />
      {note && <p id={`purchase-${id}-note`} className={`mt-1 text-xs ${error ? "text-critical" : "text-ink-soft"}`}>{note}</p>}
    </div>
  );
}

function LineFields({
  line,
  number,
  products,
  decisions,
  onChange,
  onNameDone,
  onRemove,
}: {
  line: Line;
  number: number;
  products: SaleableProduct[];
  decisions: NameDecision[];
  onChange: (change: Partial<Line>) => void;
  onNameDone: () => void;
  onRemove: () => void;
}) {
  const id = (field: string) => `line-${line.key}-${field}`;
  const product = products.find((p) => p.id === line.product_id);
  const suggestion = product ? null : findMatch(line.description, products, decisions);
  const pack = parseFloat(line.pack) || 0;
  const pieces = (parseFloat(line.quantity) || 0) * pack;

  return (
    <div role="group" aria-label={`Item ${number}`} className="rounded-xl border border-line p-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor={id("name")} className={labelClass}>Name on receipt</label>
          <Input
            id={id("name")}
            maxLength={500}
            value={line.description}
            onChange={(e) => onChange({ description: e.target.value })}
            onBlur={onNameDone}
          />
        </div>
        <div>
          <label htmlFor={id("product")} className={labelClass}>Your product</label>
          <Select
            value={line.product_id || LATER}
            onValueChange={(value) => {
              const chosen = products.find((p) => p.id === value);
              onChange({ product_id: chosen?.id ?? "", description: line.description || (chosen?.name ?? "") });
            }}
          >
            <SelectTrigger id={id("product")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={LATER}>Match later</SelectItem>
              {products.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {suggestion && (
        <p className="mt-2 text-sm text-ink-soft">
          Looks like <span className="font-medium text-foreground">{suggestion.product.name}</span>.{" "}
          <button
            type="button"
            className="font-medium text-foreground underline"
            onClick={() => onChange({ product_id: suggestion.product.id })}
          >
            Use it
          </button>
        </p>
      )}
      <div className="mt-2 flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor={id("quantity")} className={labelClass}>Quantity</label>
          <Input id={id("quantity")} type="number" step="any" min="0" value={line.quantity} onChange={(e) => onChange({ quantity: e.target.value })} />
        </div>
        <div className="min-w-0 flex-1">
          <label htmlFor={id("pack")} className={labelClass}>{product?.unit_short_code ?? "Pieces"} in each</label>
          <Input id={id("pack")} type="number" step="any" min="0" value={line.pack} onChange={(e) => onChange({ pack: e.target.value })} />
        </div>
        <div className="min-w-0 flex-1">
          <label htmlFor={id("cost")} className={labelClass}>Cost each</label>
          <Input id={id("cost")} type="number" step="any" min="0" value={line.unit_cost} onChange={(e) => onChange({ unit_cost: e.target.value })} />
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label={`Remove item ${number}`} onClick={onRemove}>
          <Trash2 className="h-3.5 w-3.5 text-critical" />
        </Button>
      </div>
      {pack !== 1 && pieces > 0 && (
        <p className="mt-2 text-sm text-ink-soft">
          Adds {pieces.toLocaleString("en-US", { maximumFractionDigits: 3 })} {product?.unit_short_code ?? "pieces"} to stock.
        </p>
      )}
    </div>
  );
}
