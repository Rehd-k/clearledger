import { renderToBuffer } from "@react-pdf/renderer";
import { NextResponse } from "next/server";

import { ReportPackDocument } from "@/components/pdf/report-pack-document";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { gatherReportPack } from "@/lib/services/reportPack";

function parseDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id || !session.organizationId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const permissions = session.permissions ?? [];
  if (
    !hasPermission(permissions, PERMISSIONS.REPORTS_EXPORT) &&
    !hasPermission(permissions, PERMISSIONS.REPORTS_FINANCIAL_STATEMENTS)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const from = parseDate(url.searchParams.get("from"));
  const to = parseDate(url.searchParams.get("to"));
  if (!from || !to) {
    return NextResponse.json(
      { error: "from and to query params (YYYY-MM-DD) required" },
      { status: 400 },
    );
  }

  const pack = await gatherReportPack(session.organizationId, from, to);
  const buffer = await renderToBuffer(ReportPackDocument({ data: pack }));

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="clearledger-report-pack-${pack.from}_${pack.to}.pdf"`,
    },
  });
}
