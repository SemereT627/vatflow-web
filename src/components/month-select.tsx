"use client";

import { usePathname, useRouter } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Ethiopian month picker; reloads the page it's on with ?month=YYYY-M. */
export function MonthSelect({ value, months }: { value: string; months: { key: string; title: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <Select value={value} onValueChange={(v) => router.push(`${pathname}?month=${v}`, { scroll: false })}>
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
