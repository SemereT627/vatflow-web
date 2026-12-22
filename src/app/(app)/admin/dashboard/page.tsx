import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowDownUp, Check, ListFilter } from "lucide-react";
import { getCurrentProfile } from "@/lib/session";
import { parseRange } from "@/lib/dashboard";
import { parseSeries } from "@/lib/sales-query";
import { loadBoard } from "@/lib/board";
import { loadSaleableProducts } from "@/lib/products-server";
import { DashboardOverview } from "@/components/dashboard-overview";
import { ReceiptBoard } from "@/components/receipt-board";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const SERIES_OPTIONS = [
  { value: "", label: "All receipts" },
  { value: "machine", label: "Machine" },
  { value: "handwritten", label: "Handwritten" },
];
const SORT_OPTIONS = [
  { value: "", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
];

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; range?: string; series?: string; sort?: string }>;
}) {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/sales");

  const params = await searchParams;
  const overview = params.view !== "board";
  const series = parseSeries(params.series);
  const sort = params.sort === "oldest" ? "oldest" : "";

  const boardHref = (next: { series?: string; sort?: string }) => {
    const q = new URLSearchParams(Object.entries({ view: "board", series, sort, ...next }).filter(([, v]) => v));
    return `/admin/dashboard?${q}`;
  };
  const tabs = [
    { label: "Overview", href: "/admin/dashboard", active: overview },
    { label: "Board", href: "/admin/dashboard?view=board", active: !overview },
    { label: "List", href: "/sales" },
    { label: "Pending review", href: "/sales?review=pending" },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-none px-4 pt-1 pb-3 md:px-8">
        <h1 className="text-2xl font-medium tracking-tight">Receipts &amp; VAT</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <nav aria-label="Dashboard views" className="flex max-w-full gap-1 overflow-x-auto rounded-lg bg-background p-1">
            {tabs.map((t) => (
              <Link
                key={t.label}
                href={t.href}
                aria-current={t.active ? "page" : undefined}
                className={`flex h-7 flex-none items-center rounded-md px-3 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-strong ${
                  t.active ? "bg-surface-2 text-foreground" : "text-ink-faint hover:text-foreground"
                }`}
              >
                {t.label}
              </Link>
            ))}
          </nav>
          {!overview && (
            <>
              <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
              <OptionMenu
                label="Filter"
                icon={<ListFilter className="size-3.5" />}
                options={SERIES_OPTIONS.map((o) => ({ ...o, href: boardHref({ series: o.value }) }))}
                value={series}
              />
              <OptionMenu
                label="Sort"
                icon={<ArrowDownUp className="size-3.5" />}
                options={SORT_OPTIONS.map((o) => ({ ...o, href: boardHref({ sort: o.value }) }))}
                value={sort}
              />
            </>
          )}
        </div>
      </div>

      {overview ? (
        <DashboardOverview shopId={session.shop.id} vatRate={session.shop.vat_rate} rangeDays={parseRange(params.range)} />
      ) : (
        <Board shopId={session.shop.id} vatRate={session.shop.vat_rate} series={series} oldestFirst={sort === "oldest"} />
      )}
    </div>
  );
}

async function Board({
  shopId,
  vatRate,
  series,
  oldestFirst,
}: {
  shopId: string;
  vatRate: number;
  series: ReturnType<typeof parseSeries>;
  oldestFirst: boolean;
}) {
  const [columns, products] = await Promise.all([loadBoard(shopId, series, oldestFirst), loadSaleableProducts(shopId)]);
  return <ReceiptBoard columns={columns} products={products} vatRate={vatRate} />;
}

/** Filter / Sort button; shows the chosen option when it isn't the default. */
function OptionMenu({
  label,
  icon,
  options,
  value,
}: {
  label: string;
  icon: React.ReactNode;
  options: { value: string; label: string; href: string }[];
  value: string;
}) {
  const chosen = value ? options.find((o) => o.value === value)?.label : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-8 items-center gap-2 rounded-lg bg-raised px-3 text-[13px] font-medium outline-none hover:text-ink-soft focus-visible:outline-2 focus-visible:outline-brand-strong">
        {icon}
        {label}
        {chosen && <span className="text-ink-soft">{chosen}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {options.map((o) => (
          <DropdownMenuItem key={o.value} asChild>
            <Link href={o.href} aria-current={o.value === value ? "true" : undefined}>
              {o.label}
              {o.value === value && <Check className="ml-auto" />}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
