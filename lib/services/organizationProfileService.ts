import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import {
  DEFAULT_ACCOUNTING_POLICIES,
  DEFAULT_GOING_CONCERN,
} from "@/lib/accounting/default-policies";
import { prisma } from "@/lib/db/prisma";
import { auditService } from "@/lib/services/auditService";

export type OrganizationProfileDto = {
  id: string;
  name: string;
  legalName: string | null;
  taxRegistrationNo: string | null;
  baseCurrency: string;
  fiscalYearStartMonth: number;
  address: string | null;
  countryOfIncorporation: string;
  natureOfOperations: string | null;
  goingConcernNote: string | null;
  accountingPolicies: string | null;
  reportingFramework: string;
  canChangeFiscalYearStart: boolean;
};

export type UpdateOrganizationProfileInput = {
  name?: string;
  legalName?: string | null;
  taxRegistrationNo?: string | null;
  address?: string | null;
  countryOfIncorporation?: string;
  natureOfOperations?: string | null;
  goingConcernNote?: string | null;
  accountingPolicies?: string | null;
  fiscalYearStartMonth?: number;
};

function emptyToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length ? trimmed : null;
}

export async function getOrganizationProfile(
  organizationId: string,
): Promise<OrganizationProfileDto> {
  const [org, journalCount] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    }),
    prisma.journalEntry.count({ where: { organizationId } }),
  ]);

  return {
    id: org.id,
    name: org.name,
    legalName: org.legalName,
    taxRegistrationNo: org.taxRegistrationNo,
    baseCurrency: org.baseCurrency,
    fiscalYearStartMonth: org.fiscalYearStartMonth,
    address: org.address,
    countryOfIncorporation: org.countryOfIncorporation,
    natureOfOperations: org.natureOfOperations,
    goingConcernNote: org.goingConcernNote ?? DEFAULT_GOING_CONCERN,
    accountingPolicies: org.accountingPolicies ?? DEFAULT_ACCOUNTING_POLICIES,
    reportingFramework: org.reportingFramework,
    canChangeFiscalYearStart: journalCount === 0,
  };
}

export async function updateOrganizationProfile(
  ctx: ServiceContext,
  input: UpdateOrganizationProfileInput,
): Promise<OrganizationProfileDto> {
  const current = await prisma.organization.findUniqueOrThrow({
    where: { id: ctx.organizationId },
  });

  if (
    input.fiscalYearStartMonth !== undefined &&
    input.fiscalYearStartMonth !== current.fiscalYearStartMonth
  ) {
    const journalCount = await prisma.journalEntry.count({
      where: { organizationId: ctx.organizationId },
    });
    if (journalCount > 0) {
      throw new Error("FISCAL_YEAR_START_LOCKED");
    }
    if (
      input.fiscalYearStartMonth < 1 ||
      input.fiscalYearStartMonth > 12
    ) {
      throw new Error("INVALID_FISCAL_YEAR_START");
    }
  }

  const updated = await prisma.organization.update({
    where: { id: ctx.organizationId },
    data: {
      name: input.name?.trim() || undefined,
      legalName:
        input.legalName === undefined ? undefined : emptyToNull(input.legalName),
      taxRegistrationNo:
        input.taxRegistrationNo === undefined
          ? undefined
          : emptyToNull(input.taxRegistrationNo),
      address:
        input.address === undefined ? undefined : emptyToNull(input.address),
      countryOfIncorporation:
        input.countryOfIncorporation?.trim() || undefined,
      natureOfOperations:
        input.natureOfOperations === undefined
          ? undefined
          : emptyToNull(input.natureOfOperations),
      goingConcernNote:
        input.goingConcernNote === undefined
          ? undefined
          : emptyToNull(input.goingConcernNote),
      accountingPolicies:
        input.accountingPolicies === undefined
          ? undefined
          : emptyToNull(input.accountingPolicies),
      fiscalYearStartMonth: input.fiscalYearStartMonth,
    },
  });

  await auditService.log({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    action: "organization.profile_update",
    entityType: "Organization",
    entityId: updated.id,
    beforeState: {
      legalName: current.legalName,
      taxRegistrationNo: current.taxRegistrationNo,
      fiscalYearStartMonth: current.fiscalYearStartMonth,
    },
    afterState: {
      legalName: updated.legalName,
      taxRegistrationNo: updated.taxRegistrationNo,
      fiscalYearStartMonth: updated.fiscalYearStartMonth,
    },
  });

  return getOrganizationProfile(ctx.organizationId);
}
