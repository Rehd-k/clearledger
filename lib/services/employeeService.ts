import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import type { EmployeeStatus } from "@/lib/generated/prisma/enums";
import { auditService } from "@/lib/services/auditService";
import { formatMoney, money } from "@/lib/utils/decimal";

export type EmployeeDto = {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string | null;
  hireDate: string;
  terminationDate: string | null;
  status: EmployeeStatus;
  basicSalary: string;
  taxRatePercent: string;
  pensionRatePercent: string;
  employerPensionPercent: string;
  bankAccountHint: string | null;
  notes: string | null;
};

export type CreateEmployeeInput = {
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  hireDate: Date;
  basicSalary: string;
  taxRatePercent?: string | null;
  pensionRatePercent?: string | null;
  employerPensionPercent?: string | null;
  bankAccountHint?: string | null;
  notes?: string | null;
};

function toDateOnlyIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function mapEmployee(row: {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string | null;
  hireDate: Date;
  terminationDate: Date | null;
  status: EmployeeStatus;
  basicSalary: { toString(): string };
  taxRatePercent: { toString(): string };
  pensionRatePercent: { toString(): string };
  employerPensionPercent: { toString(): string };
  bankAccountHint: string | null;
  notes: string | null;
}): EmployeeDto {
  return {
    id: row.id,
    employeeNumber: row.employeeNumber,
    firstName: row.firstName,
    lastName: row.lastName,
    fullName: `${row.firstName} ${row.lastName}`,
    email: row.email,
    hireDate: toDateOnlyIso(row.hireDate),
    terminationDate: row.terminationDate
      ? toDateOnlyIso(row.terminationDate)
      : null,
    status: row.status,
    basicSalary: formatMoney(row.basicSalary.toString(), 4),
    taxRatePercent: formatMoney(row.taxRatePercent.toString(), 4),
    pensionRatePercent: formatMoney(row.pensionRatePercent.toString(), 4),
    employerPensionPercent: formatMoney(
      row.employerPensionPercent.toString(),
      4,
    ),
    bankAccountHint: row.bankAccountHint,
    notes: row.notes,
  };
}

export async function listEmployees(
  organizationId: string,
  opts?: { status?: EmployeeStatus },
): Promise<EmployeeDto[]> {
  const rows = await prisma.employee.findMany({
    where: {
      organizationId,
      ...(opts?.status ? { status: opts.status } : {}),
    },
    orderBy: [{ employeeNumber: "asc" }],
  });
  return rows.map(mapEmployee);
}

export async function getEmployee(
  organizationId: string,
  id: string,
): Promise<EmployeeDto | null> {
  const row = await prisma.employee.findFirst({
    where: { id, organizationId },
  });
  return row ? mapEmployee(row) : null;
}

export async function createEmployee(
  ctx: ServiceContext,
  input: CreateEmployeeInput,
): Promise<EmployeeDto> {
  const basic = money(input.basicSalary);
  if (basic.isNeg() || basic.isZero()) {
    throw new Error("INVALID_SALARY");
  }

  const hireDate = new Date(
    Date.UTC(
      input.hireDate.getUTCFullYear(),
      input.hireDate.getUTCMonth(),
      input.hireDate.getUTCDate(),
    ),
  );

  try {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.employee.create({
        data: {
          organizationId: ctx.organizationId,
          employeeNumber: input.employeeNumber.trim(),
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          email: input.email?.trim() || null,
          hireDate,
          basicSalary: basic.toFixed(4),
          taxRatePercent: money(input.taxRatePercent || 0).toFixed(4),
          pensionRatePercent: money(input.pensionRatePercent || 0).toFixed(4),
          employerPensionPercent: money(
            input.employerPensionPercent || 0,
          ).toFixed(4),
          bankAccountHint: input.bankAccountHint?.trim() || null,
          notes: input.notes?.trim() || null,
          status: "ACTIVE",
        },
      });

      await auditService.log(
        {
          organizationId: ctx.organizationId,
          actorUserId: ctx.userId,
          action: "employee.create",
          entityType: "Employee",
          entityId: row.id,
          afterState: {
            employeeNumber: row.employeeNumber,
            name: `${row.firstName} ${row.lastName}`,
            basicSalary: row.basicSalary.toString(),
          },
        },
        tx,
      );

      return row;
    });

    return mapEmployee(created);
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      throw new Error("EMPLOYEE_NUMBER_TAKEN");
    }
    throw error;
  }
}
