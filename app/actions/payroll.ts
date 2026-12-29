"use server";

import { revalidatePath } from "next/cache";

import { requireTenantContext } from "@/lib/auth/session";
import {
  ForbiddenError,
  requirePermission,
  toForbiddenResult,
} from "@/lib/permissions/requirePermission";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { createEmployee } from "@/lib/services/employeeService";
import { createPayComponent } from "@/lib/services/payComponentService";
import {
  createAndCalculatePayRun,
  postPayRun,
} from "@/lib/services/payRunService";
import {
  createEmployeeSchema,
  createPayComponentSchema,
  createPayRunSchema,
  payRunIdSchema,
} from "@/lib/validators/payroll";

export type PayrollActionState = {
  ok: boolean;
  code?: "FORBIDDEN" | "ERROR";
  permission?: string;
  error?: string;
  message?: string;
  id?: string;
};

function forbiddenOrThrow(error: unknown): PayrollActionState {
  const forbidden = toForbiddenResult(error);
  if (forbidden) {
    return { ...forbidden, error: forbidden.message };
  }
  throw error;
}

function mapError(error: unknown): string {
  if (!(error instanceof Error)) return "Something went wrong.";
  switch (error.message) {
    case "INVALID_SALARY":
      return "Basic salary must be greater than zero.";
    case "EMPLOYEE_NUMBER_TAKEN":
      return "That employee number is already in use.";
    case "COMPONENT_CODE_TAKEN":
      return "That pay component code is already in use.";
    case "GL_ACCOUNT_INVALID":
      return "Select a valid postable GL account.";
    case "INVALID_PERIOD_RANGE":
      return "Period end must be on or after period start.";
    case "NO_ACTIVE_EMPLOYEES":
      return "Add at least one active employee before running payroll.";
    case "NEGATIVE_NET_PAY":
      return "Deductions exceed gross for an employee — check tax/pension rates.";
    case "PAYROLL_GL_MISSING":
      return "Salaries & Wages (5210) and Tax Payable (2200) accounts are required.";
    case "SYSTEM_COMPONENTS_MISSING":
      return "System pay components could not be seeded.";
    case "PAY_RUN_NOT_FOUND":
      return "Pay run was not found.";
    case "PAY_RUN_ALREADY_POSTED":
      return "This pay run is already posted.";
    case "PAY_RUN_VOIDED":
      return "Voided pay runs cannot be posted.";
    case "PAY_RUN_NOT_CALCULATED":
      return "Calculate the pay run before posting.";
    case "PAYROLL_UNBALANCED":
      return "Payroll totals do not balance — cannot post.";
    case "PERIOD_LOCKED":
    case "PERIOD_NOT_OPEN":
      return "The pay date falls in a closed or locked period.";
    case "PERIOD_NOT_FOUND":
      return "No open accounting period covers the pay date.";
    case "UNBALANCED":
      return "Journal lines are unbalanced.";
    case "ACCOUNT_NO_POSTING":
      return "A payroll GL account does not allow posting.";
    default:
      return error.message || "Something went wrong.";
  }
}

function parseDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export async function createEmployeeAction(
  _prev: PayrollActionState,
  formData: FormData,
): Promise<PayrollActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.PAYROLL_VIEW_AND_PROCESS);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = createEmployeeSchema.safeParse({
    employeeNumber: formData.get("employeeNumber"),
    firstName: formData.get("firstName"),
    lastName: formData.get("lastName"),
    email: formData.get("email") || null,
    hireDate: formData.get("hireDate"),
    basicSalary: formData.get("basicSalary"),
    taxRatePercent: formData.get("taxRatePercent") || "0",
    pensionRatePercent: formData.get("pensionRatePercent") || "0",
    employerPensionPercent: formData.get("employerPensionPercent") || "0",
    bankAccountHint: formData.get("bankAccountHint") || null,
    notes: formData.get("notes") || null,
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the employee fields." };
  }

  try {
    const employee = await createEmployee(ctx, {
      ...parsed.data,
      email: parsed.data.email || null,
      hireDate: parseDate(parsed.data.hireDate),
    });
    revalidatePath("/payroll");
    return {
      ok: true,
      id: employee.id,
      message: `Employee ${employee.employeeNumber} created.`,
    };
  } catch (error) {
    if (error instanceof ForbiddenError) return forbiddenOrThrow(error);
    return { ok: false, code: "ERROR", error: mapError(error) };
  }
}

export async function createPayComponentAction(
  _prev: PayrollActionState,
  formData: FormData,
): Promise<PayrollActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.PAYROLL_VIEW_AND_PROCESS);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = createPayComponentSchema.safeParse({
    code: formData.get("code"),
    name: formData.get("name"),
    kind: formData.get("kind"),
    isTaxable: formData.get("isTaxable") === "on" || formData.get("isTaxable") === "true",
    glAccountId: formData.get("glAccountId") || null,
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the component fields." };
  }

  try {
    const component = await createPayComponent(ctx, parsed.data);
    revalidatePath("/payroll");
    return {
      ok: true,
      id: component.id,
      message: `Component ${component.code} created.`,
    };
  } catch (error) {
    if (error instanceof ForbiddenError) return forbiddenOrThrow(error);
    return { ok: false, code: "ERROR", error: mapError(error) };
  }
}

export async function createPayRunAction(
  _prev: PayrollActionState,
  formData: FormData,
): Promise<PayrollActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.PAYROLL_VIEW_AND_PROCESS);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = createPayRunSchema.safeParse({
    periodStart: formData.get("periodStart"),
    periodEnd: formData.get("periodEnd"),
    payDate: formData.get("payDate"),
    description: formData.get("description") || null,
    employeeIdsJson: formData.get("employeeIdsJson") || null,
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Please check the pay run fields." };
  }

  let employeeIds: string[] | undefined;
  if (parsed.data.employeeIdsJson) {
    try {
      const raw = JSON.parse(parsed.data.employeeIdsJson) as unknown;
      if (Array.isArray(raw)) {
        employeeIds = raw.filter((id): id is string => typeof id === "string");
      }
    } catch {
      return { ok: false, code: "ERROR", error: "Invalid employee selection." };
    }
  }

  try {
    const run = await createAndCalculatePayRun(ctx, {
      periodStart: parseDate(parsed.data.periodStart),
      periodEnd: parseDate(parsed.data.periodEnd),
      payDate: parseDate(parsed.data.payDate),
      description: parsed.data.description,
      employeeIds,
    });
    revalidatePath("/payroll");
    revalidatePath("/journals");
    return {
      ok: true,
      id: run.id,
      message: `Pay run ${run.runNumber} calculated for ${run.employeeCount} employee(s).`,
    };
  } catch (error) {
    if (error instanceof ForbiddenError) return forbiddenOrThrow(error);
    return { ok: false, code: "ERROR", error: mapError(error) };
  }
}

export async function postPayRunAction(
  _prev: PayrollActionState,
  formData: FormData,
): Promise<PayrollActionState> {
  const ctx = await requireTenantContext();
  try {
    await requirePermission(ctx, PERMISSIONS.PAYROLL_VIEW_AND_PROCESS);
  } catch (error) {
    return forbiddenOrThrow(error);
  }

  const parsed = payRunIdSchema.safeParse({
    payRunId: formData.get("payRunId"),
  });
  if (!parsed.success) {
    return { ok: false, code: "ERROR", error: "Missing pay run id." };
  }

  try {
    const run = await postPayRun(ctx, parsed.data.payRunId);
    revalidatePath("/payroll");
    revalidatePath("/journals");
    revalidatePath("/accounts");
    return {
      ok: true,
      id: run.id,
      message: `Posted ${run.runNumber} → journal ${run.journalEntryNumber}.`,
    };
  } catch (error) {
    if (error instanceof ForbiddenError) return forbiddenOrThrow(error);
    return { ok: false, code: "ERROR", error: mapError(error) };
  }
}
