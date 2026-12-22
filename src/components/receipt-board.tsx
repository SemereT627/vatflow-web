"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, Package, Plus, UsersRound, Wallet } from "lucide-react";
import type { BoardColumn, BoardSale } from "@/lib/board";
import { MACHINE_PATTERN } from "@/lib/sales-query";
import { formatEthiopianDate } from "@/lib/ethiopian";
import { formatGregorianDate, formatMoney, formatNumber } from "@/lib/utils";
import { SaleDetailDialog } from "@/components/sale-detail-dialog";
import { Column, CardHead, Pill, cardClass, cardLinkClass, footButton, iconButton, type Marker } from "@/components/board";
import { SaleForm, type SaleableProduct } from "@/components/sale-form";

const MARKER: Record<BoardColumn["key"], Marker> = {
  pending: "orange",
  rejected: "red",
  approved: "green",
  voided: "grey",
};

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
        <Column
          key={col.key}
          label={col.label}
          marker={MARKER[col.key]}
          count={col.total}
          className="max-h-full w-72 flex-none xl:w-auto xl:min-w-72 xl:flex-1"
          actions={
            <>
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
            </>
          }
        >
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
          {col.key === "approved" && <AddSale products={products} vatRate={vatRate} />}
        </Column>
      ))}

      <SaleDetailDialog isAdmin saleId={saleId} open={saleId !== null} onOpenChange={(open) => !open && setSaleId(null)} />
    </div>
  );
}

/** "Add new" at the foot of a column. */
export function AddSale({ products, vatRate }: { products: SaleableProduct[]; vatRate: number }) {
  return (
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
      className={`${cardClass} ${cardLinkClass} block w-full text-left`}
    >
      <CardHead label="Buyer" value={sale.buyer_name ?? "Walk-in customer"}>
        #{sale.vat_receipt_number}
      </CardHead>
      <span className="block px-3 pt-3 pb-2.5">
        <span className="block truncate text-sm font-medium">
          {items[0]?.description ?? "No items"}
          {items.length > 1 && <span className="text-ink-soft"> +{items.length - 1} more</span>}
        </span>
        <span className="mt-2.5 flex items-center gap-1.5">
          <UsersRound className="size-3.5 flex-none text-ink-faint" aria-hidden="true" />
          <Pill>{sale.profiles?.full_name ?? "Unknown seller"}</Pill>
          <Pill tone={sale.client_id ? "blue" : "violet"}>{sale.client_id ? "Mobile" : "Web"}</Pill>
          {handwritten && <Pill tone="orange">Handwritten</Pill>}
        </span>
        <span className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-soft tabular-nums [&_svg]:size-3 [&_svg]:flex-none [&_svg]:text-ink-faint">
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
      </span>
    </button>
  );
}
