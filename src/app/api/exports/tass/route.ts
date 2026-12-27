import { NextRequest, NextResponse } from "next/server";
import { getCurrentProfile } from "@/lib/session";
import { loadMonthSales } from "@/lib/journal";
import { loadMonthPurchases } from "@/lib/purchases-server";
import { purchaseDeclaration, salesDeclaration, tassFile, type TassSheet } from "@/lib/tass";
import { ethiopianMonthName } from "@/lib/ethiopian";

/** One Ethiopian month's TASS upload file: ?kind=sales|purchases&year=2019&month=3 */
export async function GET(request: NextRequest) {
  const session = await getCurrentProfile();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (session.profile.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const params = request.nextUrl.searchParams;
  const kind = params.get("kind");
  const year = parseInt(params.get("year") ?? "", 10);
  const month = parseInt(params.get("month") ?? "", 10);
  if (kind !== "sales" && kind !== "purchases") {
    return NextResponse.json({ error: "Provide a kind: sales or purchases." }, { status: 400 });
  }
  if (!year || !month || month < 1 || month > 13) {
    return NextResponse.json({ error: "Provide a valid Ethiopian year and month (1-13)." }, { status: 400 });
  }
  if (kind === "sales" && !(session.shop.mrc_number && session.shop.commodity_code)) {
    return NextResponse.json({ error: "Set the MRC and commodity code in Shop settings first." }, { status: 409 });
  }

  let sheet: TassSheet;
  try {
    sheet =
      kind === "sales"
        ? salesDeclaration(await loadMonthSales(session.shop.id, year, month), session.shop).sheet
        : purchaseDeclaration(await loadMonthPurchases(session.shop.id, year, month));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }

  const title = `TASS ${kind} ${ethiopianMonthName(month)} ${year}`;
  return new NextResponse(new Uint8Array(tassFile(sheet)), {
    headers: {
      "Content-Type": "application/vnd.ms-excel",
      "Content-Disposition": `attachment; filename="${title}.xls"`,
    },
  });
}
