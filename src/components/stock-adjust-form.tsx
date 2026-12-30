"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import { adjustStock } from "@/app/actions/purchases";
import type { SaleableProduct } from "@/components/sale-form";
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
  DialogTrigger,
} from "@/components/ui/dialog";

const labelClass = "mb-1.5 block text-xs font-medium text-ink-soft";

export function StockAdjustForm({ products }: { products: SaleableProduct[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [productId, setProductId] = useState("");
  const [direction, setDirection] = useState<"add" | "remove">("add");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const product = products.find((p) => p.id === productId);

  function change(next: boolean) {
    setOpen(next);
    setProductId("");
    setDirection("add");
    setError(null);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const quantity = Math.round(parseFloat(String(data.get("quantity"))) * 1000) / 1000;
    if (!productId || !(quantity > 0)) {
      setError("Pick an item and enter a quantity greater than 0.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await adjustStock(productId, direction === "add" ? quantity : -quantity, String(data.get("reason")));
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
      change(false);
    } catch {
      setError("Couldn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button>
          <SlidersHorizontal />
          Correct stock
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Correct stock</DialogTitle>
          <DialogDescription>
            For stock already on the shelf, or items damaged, lost or returned. Use Purchases for new supplier receipts.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="stock-product" className={labelClass}>Item</label>
            <Select value={productId} onValueChange={setProductId}>
              <SelectTrigger id="stock-product">
                <SelectValue placeholder="Select item…" />
              </SelectTrigger>
              <SelectContent>
                {products.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="stock-direction" className={labelClass}>Change</label>
              <Select value={direction} onValueChange={(v) => setDirection(v as "add" | "remove")}>
                <SelectTrigger id="stock-direction">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="add">Add to stock</SelectItem>
                  <SelectItem value="remove">Take out of stock</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label htmlFor="stock-quantity" className={labelClass}>
                Quantity{product ? ` (${product.unit_short_code})` : ""}
              </label>
              <Input id="stock-quantity" name="quantity" type="number" step="any" min="0" required />
            </div>
          </div>
          <div>
            <label htmlFor="stock-reason" className={labelClass}>Reason</label>
            <Input id="stock-reason" name="reason" required maxLength={500} placeholder="e.g. 2 damaged in storage" />
          </div>
          {error && <p role="alert" className="text-sm text-critical">{error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save correction"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
