import Link from "next/link";
import { redirect } from "next/navigation";
import { Ban } from "lucide-react";
import { getCurrentProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ReportForm } from "@/components/report-form";
import { ExportTemplateForm } from "@/components/export-template-form";
import type { TemplateColumn } from "@/lib/export-template";

export default async function AdminReportsPage() {
  const session = await getCurrentProfile();
  if (!session) redirect("/login");
  if (session.profile.role !== "admin") redirect("/sales");

  const supabase = await createClient();
  const { data: template } = await supabase
    .from("export_templates")
    .select("columns")
    .or(`shop_id.eq.${session.shop.id},shop_id.is.null`)
    .eq("is_active", true)
    .order("shop_id", { ascending: false, nullsFirst: false })
    .limit(1)
    .single();

  const columns = (template?.columns as TemplateColumn[]) ?? [];

  return (
    <div className="px-4 pt-2 pb-6 md:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">Monthly journal</h1>
          <p className="text-sm text-ink-soft">
            Download each month&apos;s VAT receipts as an XLSX file.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/reports/voided"
            className="inline-flex items-center gap-2 h-9 rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink-soft hover:bg-surface-2 hover:text-foreground"
          >
            <Ban className="h-3.5 w-3.5" />
            Voided sales
          </Link>
          <ExportTemplateForm columns={columns} />
          <ReportForm />
        </div>
      </div>
    </div>
  );
}
