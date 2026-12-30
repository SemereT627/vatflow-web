import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getCurrentProfile } from "@/lib/session";
import { journalRows, loadJournalColumns, loadJournalSales, type JournalRow } from "@/lib/journal";
import { journalTitle } from "@/lib/ethiopian";

export async function GET(request: NextRequest) {
  const session = await getCurrentProfile();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (session.profile.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const year = parseInt(request.nextUrl.searchParams.get("year") ?? "", 10);
  const month = parseInt(request.nextUrl.searchParams.get("month") ?? "", 10);
  if (!year || !month || month < 1 || month > 13) {
    return NextResponse.json({ error: "Provide a valid Ethiopian year and month (1-13)." }, { status: 400 });
  }

  let rows: JournalRow[];
  try {
    rows = journalRows(await loadJournalSales(session.shop.id, year, month));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
  const columns = await loadJournalColumns(session.shop.id);

  const title = journalTitle(session.shop.owner_name, month, year);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(title.slice(0, 31));
  sheet.columns = columns.map((c) => ({ header: c.header, key: c.field, width: 20 }));
  sheet.addRows(rows);

  const buffer = await workbook.xlsx.writeBuffer();

  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${title}.xlsx"`,
    },
  });
}
