import { NextResponse } from "next/server";

import { requireTenantContext } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import {
  backupToCsvSheets,
  exportOrganizationBackup,
} from "@/lib/services/backupService";
import { rateLimitMutation } from "@/lib/security/rate-limit";

export const instant = false;

type Params = { params: Promise<{ format: string }> };

export async function GET(_request: Request, { params }: Params) {
  const ctx = await requireTenantContext();

  if (!hasPermission(ctx.permissions, PERMISSIONS.ORG_MANAGE_USERS_ROLES)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", message: "Missing org:manage_users_roles" },
      { status: 403 },
    );
  }

  const limited = rateLimitMutation(ctx.userId, "backup-export");
  if (!limited.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMITED",
        message: `Retry in ${limited.retryAfterSec}s`,
      },
      { status: 429 },
    );
  }

  const { format } = await params;
  const payload = await exportOrganizationBackup(ctx);
  const stamp = payload.exportedAt.slice(0, 10);
  const baseName = `clearledger-backup-${stamp}`;

  if (format === "json") {
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${baseName}.json"`,
      },
    });
  }

  if (format === "csv") {
    const sheets = backupToCsvSheets(payload);
    // Multi-sheet as a zip-less pack: sheet markers for simple restore tooling.
    const body = Object.entries(sheets)
      .map(([name, csv]) => `### SHEET: ${name}\n${csv}`)
      .join("\n\n");
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${baseName}.csv"`,
      },
    });
  }

  return NextResponse.json(
    { ok: false, error: "Use format=json or format=csv" },
    { status: 400 },
  );
}
