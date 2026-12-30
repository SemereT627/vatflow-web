"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, Package, UsersRound, Wallet } from "lucide-react";
import type { PendingSale } from "@/lib/review";
import { MACHINE_PATTERN } from "@/lib/sales-query";
import { formatEthiopianDate } from "@/lib/ethiopian";
import { formatGregorianDate, formatMoney, formatNumber, lateBy } from "@/lib/utils";
import { SaleDetailDialog } from "@/components/sale-detail-dialog";
import { CardHead, Pill, cardClass, cardLinkClass, footButton } from "@/components/board";

/** The longest-waiting receipts; a card opens the receipt with its Approve and Reject. */
export function PendingReceipts({ sales, total }: { sales: PendingSale[]; total: number }) {
  const [saleId, setSaleId] = useState<string | null>(null);

  return (
    <>
      {sales.length > 0 ? (
        <ul className="flex-1 space-y-2">
          {sales.map((sale) => (
            <li key={sale.id}>
              <ReceiptCard sale={sale} onOpen={() => setSaleId(sale.id)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex min-h-40 flex-1 items-center justify-center text-[13px] text-ink-faint">Every receipt is reviewed</p>
      )}
      {total > sales.length && (
        <Link href="/sales?review=pending" className={`${footButton} mt-1 text-ink-soft`}>
          View all {formatNumber(total)}
        </Link>
      )}
      <SaleDetailDialog isAdmin saleId={saleId} open={saleId !== null} onOpenChange={(open) => !open && setSaleId(null)} />
    </>
  );
}

function ReceiptCard({ sale, onOpen }: { sale: PendingSale; onOpen: () => void }) {
  const items = sale.sale_items;
  const total = items.reduce((sum, i) => sum + i.value_after_vat, 0);
  const late = lateBy(sale.sale_date, sale.created_at);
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
        <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <UsersRound className="size-3.5 flex-none text-ink-faint" aria-hidden="true" />
          <Pill>{sale.profiles?.full_name ?? "Unknown seller"}</Pill>
          <Pill tone={sale.client_id ? "blue" : "violet"}>{sale.client_id ? "Mobile" : "Web"}</Pill>
          {handwritten && <Pill tone="orange">Handwritten</Pill>}
          {late && <Pill tone="orange" title="How long after its date the receipt reached VatFlow">{late} late</Pill>}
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
