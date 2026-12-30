import { toGC } from "kenat";

/**
 * Turns the text read off a supplier receipt into a filled-in purchase form.
 *
 * ponytail: the layouts are guesses (fiscal machine slips and printed invoice
 * tables) until real samples arrive. Add each sample's text to receipt.test.mjs,
 * then adjust the patterns here. An admin always checks the result.
 */
export type ReceiptDraft = {
  seller_name: string;
  seller_tin: string;
  receipt_number: string;
  receipt_date: string | null; // ISO Gregorian date
  mrc_number: string;
  prices_include_vat: boolean | null; // null: the receipt doesn't say
  items: { description: string; quantity: number; unit_cost: number }[];
  /** What the item lines should add up to, as printed. */
  printed_total: number | null;
};

const NUM = String.raw`\d[\d,]*(?:\.\d+)?`;
const MONEY = String.raw`\d[\d,]*\.\d{2}`;
const UNIT = String.raw`(?:pcs?|pieces?|ea|each|no|kgs?|gm?|ltrs?|lit(?:er|re)s?|l|m2|m3|mtrs?|met(?:er|re)s?|m|box(?:es)?|ctns?|cartons?|packs?|pkts?|rolls?|sets?|bags?|dozens?|dz|ቁጥር|ኪሎ|ሊትር|ካርቶን)\.?`;

const TABLE_ROW = new RegExp(
  String.raw`^(?:\d{1,3}[.)|]?\s+)?(.*?\p{L}.*?)\s+(?:${UNIT}\s+)?(${NUM})\s+(?:${UNIT}\s+)?(${NUM})\s+\*?(${NUM})$`,
  "iu",
);
const TIMES_ROW = new RegExp(
  String.raw`^(.*?)\s*\b(${NUM})\s*(?:${UNIT}\s*)?[x×*@]\s*\*?(${NUM})(?:\s*=?\s*\*?(${MONEY}))?$`,
  "iu",
);
const NAME_AMOUNT = new RegExp(String.raw`^(.*?\p{L}.*?)\s+\*?(${MONEY})$`, "iu");
const LAST_MONEY = new RegExp(String.raw`(${MONEY})\D*$`);

const SUBTOTAL = /^\W*(sub\s*-?\s*total|taxable|txbl|total\s*(before|excl)|ንዑስ)/i;
const TAX = /^\W*(tax|vat|ተ\.?\s*እ\.?\s*ታ)/i;
const TOTAL = /^\W*(grand\s*total|net\s*total|total|ጠቅላላ|ድምር)/i;
const TABLE_HEAD = /description|item\s*name|\bqty\b|quantity|unit\s*price|u\.?\s*price|የዕቃው|መግለጫ|ብዛት/gi;
const NOT_A_NAME =
  /\btin\b|\btel\b|phone|mobile|\bfax\b|\bfs\s*no|invoice|receipt|\bdate\b|\btime\b|kebele|woreda|sub\s*-?city|street|\broad\b|\bp\.?\s*o\.?\s*box|e-?mail|www\.|vat\s*reg|^\W*addis\s*ababa|ስልክ|ቀን|ደረሰኝ|ክፍለ\s*ከተማ|ወረዳ/i;

const toNumber = (text: string) => Number(text.replaceAll(",", ""));
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.002);
const tidyName = (text: string) =>
  text
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, "")
    .replace(/\s+/g, " ");

/** Fixes what text recognition usually gets wrong: "1,500. 00", "1.500.00", stray bars. "1 500.00" stays: it may be 1 at 500.00. */
function clean(line: string): string {
  return line
    .replace(/[|¦_~“”"]/g, " ")
    .replace(/(\d{2})\s?\.\s+(\d{2})(?!\d)/g, "$1.$2")
    .replace(/\b(\d{1,3})\.(\d{3}\.\d{2})\b/g, "$1,$2")
    .replace(/\s+/g, " ")
    .trim();
}

/** Receipts print either calendar; an Ethiopian year is 7 or 8 behind. */
export function parseReceiptDate(text: string, todayIso: string): string | null {
  const thisYear = Number(todayIso.slice(0, 4));
  const found = [
    ...[...text.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)].map((m) => [m[1], m[2], m[3]]),
    ...[...text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/g)].map((m) => [m[3], m[2], m[1]]),
  ];
  for (const parts of found) {
    let [year, month, day] = parts.map(Number);
    if (year < 100) year += 2000;
    if (year <= thisYear - 6) {
      if (month > 13 || day > 30 || month < 1 || day < 1) continue;
      try {
        ({ year, month, day } = toGC(year, month, day));
      } catch {
        continue;
      }
    } else if (month > 12) {
      [month, day] = [day, month];
    }
    const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const real = new Date(`${iso}T00:00:00Z`);
    if (isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== iso) continue;
    if (iso <= todayIso && year >= thisYear - 2) return iso;
  }
  return null;
}

function parseItems(lines: string[]): ReceiptDraft["items"] {
  const items: ReceiptDraft["items"] = [];
  let heading: string | null = null; // a name printed above its quantity line
  let pending: { quantity: number; unit_cost: number } | null = null; // "10 x 150.00" printed above its name
  const add = (name: string, quantity: number, unit_cost: number) => {
    const description = tidyName(name);
    if (description && quantity > 0) items.push({ description, quantity, unit_cost });
    heading = null;
    pending = null;
  };

  lines.forEach((line, i) => {
    const row = TABLE_ROW.exec(line);
    if (row) {
      const [quantity, cost, total] = row.slice(2).map(toNumber);
      if (near(quantity * cost, total)) return add(row[1], quantity, cost);
    }
    const times = TIMES_ROW.exec(line);
    if (times) {
      const [quantity, unit_cost] = [toNumber(times[2]), toNumber(times[3])];
      if (/\p{L}{2}/u.test(times[1])) return add(times[1], quantity, unit_cost);
      const below = NAME_AMOUNT.exec(lines[i + 1] ?? "");
      const nameIsBelow = !times[4] && below && near(quantity * unit_cost, toNumber(below[2]));
      if (heading && !nameIsBelow) return add(heading, quantity, unit_cost);
      pending = { quantity, unit_cost };
      return;
    }
    const priced = NAME_AMOUNT.exec(line);
    if (priced) {
      const amount = toNumber(priced[2]);
      return pending ? add(priced[1], pending.quantity, pending.unit_cost) : add(priced[1], 1, amount);
    }
    if (/\p{L}{2}/u.test(line)) {
      if (pending) return add(line, pending.quantity, pending.unit_cost);
      heading = line;
    }
  });
  return items;
}

export function parseReceipt(text: string, options: { ownTin?: string | null; today: string }): ReceiptDraft {
  const lines = text.split(/\r?\n/).map(clean).filter(Boolean);

  // Items sit between the header (or a table's column titles) and the first totals line.
  const headAt = lines.findIndex((l) => new Set(l.toLowerCase().match(TABLE_HEAD)).size >= 2);
  const isItem = (l: string) => TABLE_ROW.test(l) || TIMES_ROW.test(l) || NAME_AMOUNT.test(l);
  const isTotals = (l: string) => (SUBTOTAL.test(l) || TAX.test(l) || TOTAL.test(l)) && LAST_MONEY.test(l);
  let start = headAt >= 0 ? headAt + 1 : lines.findIndex((l) => isItem(l) && !isTotals(l) && !NOT_A_NAME.test(l));
  if (start < 0) start = lines.length;
  let end = lines.findIndex((l, i) => i >= start && isTotals(l));
  if (end < 0) end = lines.length;
  // On slips a name may be printed above the first quantity line.
  if (headAt < 0 && start > 0 && TIMES_ROW.test(lines[start]) && !NOT_A_NAME.test(lines[start - 1])) start -= 1;
  const header = lines.slice(0, start);
  const items = parseItems(lines.slice(start, end).filter((l) => !NOT_A_NAME.test(l)));

  const amount = (label: RegExp) => {
    const line = lines.slice(end).find((l) => label.test(l) && LAST_MONEY.test(l));
    return line ? toNumber(LAST_MONEY.exec(line)![1]) : null;
  };
  const subtotal = amount(SUBTOTAL);
  const total = amount(TOTAL);
  const taxed = (amount(TAX) ?? 0) > 0;
  const sum = items.reduce((s, i) => s + i.quantity * i.unit_cost, 0);
  let includesVat: boolean | null = null;
  if (taxed && total !== null && near(sum, total)) includesVat = true;
  else if ((subtotal !== null && near(sum, subtotal)) || (taxed && total !== null && near(sum * 1.15, total))) includesVat = false;

  const tins = lines
    .filter((l) => !/buyer|customer|bill(ed)?\s*to|የገዢ/i.test(l))
    .flatMap((l) => [...l.matchAll(/(?:tin|ቲን|መለያ)[^\d]{0,20}(\d{10,13})\b/gi)].map((m) => m[1]))
    .filter((tin) => tin !== options.ownTin);

  const joined = lines.join("\n");
  const fiscal = /\bF\s?[S5]\s*\.?\s*N[o0]\s*[.:#]*\s*(\d+)/i.exec(joined);
  const receipt =
    /(?:invoice|receipt|bill|voucher|ref(?:erence)?|ደረሰኝ)\s*(?:no|number|nr|n°|ቁጥር|#)\s*[.:#]*\s*([A-Z0-9/-]*\d[A-Z0-9/-]*)/i.exec(joined);

  return {
    seller_name: header.find((l) => (l.match(/\p{L}/gu)?.length ?? 0) >= 3 && !NOT_A_NAME.test(l)) ?? "",
    seller_tin: tins[0] ?? "",
    // Machine receipts are recorded as FS00000123, like in the TASS files.
    receipt_number: fiscal ? `FS${fiscal[1]}` : (receipt?.[1] ?? ""),
    mrc_number: /\bMRC\s*(?:no)?\s*[.:#]*\s*([A-Z0-9]{10})\b/i.exec(joined)?.[1].toUpperCase() ?? "",
    receipt_date: parseReceiptDate(joined, options.today),
    prices_include_vat: includesVat,
    items,
    printed_total: includesVat === false ? (subtotal ?? (total === null ? null : total / 1.15)) : (total ?? subtotal),
  };
}
