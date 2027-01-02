import "server-only";

import { prisma } from "@/lib/db/prisma";
import {
  buildApAgingReport,
  buildArAgingReport,
} from "@/lib/services/agingService";
import type { ReportPackData } from "@/lib/services/reportExportService";
import {
  buildBalanceSheet,
  buildCashFlow,
  buildProfitAndLoss,
  buildTrialBalance,
  resolveFiscalYearStart,
} from "@/lib/services/reportService";
import { buildStatutoryStatements } from "@/lib/services/statutoryReportService";

function toUtcDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export async function gatherReportPack(
  organizationId: string,
  from: Date,
  to: Date,
): Promise<ReportPackData> {
  const fromDate = toUtcDate(from);
  const toDate = toUtcDate(to);
  const fyStart = await resolveFiscalYearStart(organizationId, toDate);

  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { name: true, legalName: true, baseCurrency: true },
  });

  const [
    trialBalance,
    profitAndLoss,
    balanceSheet,
    cashFlow,
    arAging,
    apAging,
    statutory,
  ] = await Promise.all([
    buildTrialBalance(organizationId, toDate, "ADJUSTED"),
    buildProfitAndLoss(organizationId, { from: fromDate, to: toDate }),
    buildBalanceSheet(organizationId, toDate, fyStart),
    buildCashFlow(organizationId, { from: fromDate, to: toDate }),
    buildArAgingReport(organizationId, toDate),
    buildApAgingReport(organizationId, toDate),
    buildStatutoryStatements(organizationId, fromDate, toDate),
  ]);

  return {
    orgName: org.legalName?.trim() || org.name,
    currency: org.baseCurrency,
    from: fromDate.toISOString().slice(0, 10),
    to: toDate.toISOString().slice(0, 10),
    trialBalance,
    profitAndLoss,
    balanceSheet,
    cashFlow,
    arAging,
    apAging,
    statutory,
  };
}
