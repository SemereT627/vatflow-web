"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Ethiopian month picker; reloads the page it's on with ?month=YYYY-M, keeping its other settings. */
export function MonthSelect({ value, months }: { value: string; months: { key: string; title: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function open(month: string) {
    const next = new URLSearchParams(params);
    next.set("month", month);
    router.push(`${pathname}?${next}`, { scroll: false });
  }

  return (
    <Select value={value} onValueChange={open}>
      <SelectTrigger className="w-40 border-transparent bg-raised" aria-label="Month">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {months.map((m) => (
          <SelectItem key={m.key} value={m.key}>
            {m.title}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
