"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, Package, Plus, UserRound, Wallet } from "lucide-react";
import type { BoardColumn, BoardSale } from "@/lib/board";
import { MACHINE_PATTERN } from "@/lib/sales-query";
import { formatEthiopianDate } from "@/lib/ethiopian";
import { formatGregorianDate, formatMoney, formatNumber } from "@/lib/utils";
import { SaleDetailDialog } from "@/components/sale-detail-dialog";
import { SaleForm, type SaleableProduct } from "@/components/sale-form";

const MARKER: Record<BoardColumn["key"], string> = {
  pending: "bg-warn",
  rejected: "bg-critical",
  approved: "bg-brand",
  voided: "bg-ink-faint",
};
const iconButton =
  "flex size-7 items-center justify-center rounded-md text-ink-faint transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand-strong";
const footButton =
  "flex h-9 w-full flex-none items-center gap-2 rounded-lg px-2 text-[13px] font-medium transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-strong";

/** Receipts as cards, one column per review state; a card opens the receipt (and its Approve/Reject). */
export function ReceiptBoard({
  columns,
  products,
  vatRate,
}: {
  columns: BoardColumn[];
  products: SaleableProduct[];
  vatRate: number;
}) {
  const [saleId, setSaleId] = useState<string | null>(null);

  return (
    <div className="flex min-h-96 flex-1 items-start gap-3 overflow-x-auto px-4 pb-6 md:px-8">
      {columns.map((col) => (
        <section
          key={col.key}
          aria-label={col.label}
          className="flex max-h-full w-72 flex-none flex-col rounded-xl border border-line bg-surface/50 p-2 xl:w-auto xl:min-w-72 xl:flex-1"
        >
          <div className="flex flex-none items-center gap-2 pb-2 pl-1">
            <span className={`h-4 w-[3px] rounded-full ${MARKER[col.key]}`} aria-hidden="true" />
            <h2 className="truncate text-[13px] font-semibold">{col.label}</h2>
            <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-soft tabular-nums">
              {formatNumber(col.total)}
            </span>
            <div className="ml-auto flex">
              {/* A receipt entered on the web is approved on save, so only this column can take one. */}
              {col.key === "approved" && (
                <SaleForm
                  products={products}
                  vatRate={vatRate}
                  trigger={
                    <button type="button" aria-label="New sale" title="New sale" className={iconButton}>
                      <Plus className="size-4" />
                    </button>
                  }
                />
              )}
              <Link href={col.href} aria-label={`Open ${col.label.toLowerCase()} as a list`} title="Open as a list" className={iconButton}>
                <ArrowUpRight className="size-4" />
              </Link>
            </div>
          </div>

          {col.sales.length > 0 ? (
            <ul className="min-h-0 space-y-2 overflow-y-auto">
              {col.sales.map((sale) => (
                <li key={sale.id}>
                  <ReceiptCard sale={sale} onOpen={() => setSaleId(sale.id)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 py-6 text-center text-[13px] text-ink-faint">No receipts</p>
          )}

          {col.total > col.sales.length && (
            <Link href={col.href} className={`${footButton} mt-1 text-ink-soft`}>
              View all {formatNumber(col.total)}
            </Link>
          )}
          {col.key === "approved" && (
            <SaleForm
              products={products}
              vatRate={vatRate}
              trigger={
                <button type="button" className={`${footButton} mt-1`}>
                  <Plus className="size-4 text-ink-soft" />
                  Add new
                </button>
              }
            />
          )}
        </section>
      ))}

      <SaleDetailDialog isAdmin saleId={saleId} open={saleId !== null} onOpenChange={(open) => !open && setSaleId(null)} />
    </div>
  );
}

function ReceiptCard({ sale, onOpen }: { sale: BoardSale; onOpen: () => void }) {
  const items = sale.sale_items;
  const total = items.reduce((sum, i) => sum + i.value_after_vat, 0);
  const handwritten = sale.vat_receipt_number.length !== MACHINE_PATTERN.length;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="block w-full rounded-lg border border-line bg-surface p-3 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-strong"
    >
      <span className="flex items-center justify-between gap-2 text-[11px] text-ink-faint">
        <span className="truncate">
          Buyer: <span className="text-ink-soft">{sale.buyer_name ?? "Walk-in customer"}</span>
        </span>
        <span className="num flex-none">#{sale.vat_receipt_number}</span>
      </span>
      <span className="mt-2 block truncate text-sm font-medium">
        {items[0]?.description ?? "No items"}
        {items.length > 1 && <span className="text-ink-soft"> +{items.length - 1} more</span>}
      </span>
      <span className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium">
        <UserRound className="size-3.5 flex-none text-ink-faint" aria-hidden="true" />
        <span className="truncate rounded-md bg-surface-2 px-1.5 py-0.5">{sale.profiles?.full_name ?? "Unknown seller"}</span>
        <span className="flex-none rounded-md bg-good-bg px-1.5 py-0.5 text-good">{sale.client_id ? "Mobile" : "Web"}</span>
        {handwritten && <span className="flex-none rounded-md bg-warn-bg px-1.5 py-0.5 text-warn">Handwritten</span>}
      </span>
      <span className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-soft tabular-nums [&_svg]:size-3 [&_svg]:flex-none [&_svg]:text-ink-faint">
        <span className="flex items-center gap-1" title={`${items.length} line${items.length === 1 ? "" : "s"}`}>
          <Package aria-hidden="true" />
          {items.length}
        </span>
        <span className="flex items-center gap-1 whitespace-nowrap" title="Total after VAT">
          <Wallet aria-hidden="true" />
          {formatMoney(total)} ETB
        </span>
        <span className="ml-auto flex flex-none items-center gap-1" title={`${formatEthiopianDate(sale.sale_date)} E.C.`}>
          <CalendarDays aria-hidden="true" />
          {formatGregorianDate(sale.sale_date)}
        </span>
      </span>
    </button>
  );
}
