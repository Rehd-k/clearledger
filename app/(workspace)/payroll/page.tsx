import Link from "next/link";
import { redirect } from "next/navigation";

import { CreateEmployeeForm } from "@/components/payroll/create-employee-form";
import { CreatePayRunForm } from "@/components/payroll/create-pay-run-form";
import { PostPayRunButton } from "@/components/payroll/post-pay-run-button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { requireTenantContext } from "@/lib/auth/session";
import { resolveWorkspaceFiscalYear } from "@/lib/fiscal-year/workspace";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { listEmployees } from "@/lib/services/employeeService";
import {
  ensureSystemPayComponents,
  listPayComponents,
} from "@/lib/services/payComponentService";
import {
  getPayRun,
  listPayRuns,
  type PayRunDto,
  type PayslipDto,
} from "@/lib/services/payRunService";

/** Session + Prisma reads are request-bound. */
export const instant = false;

type PageProps = {
  searchParams: Promise<{ run?: string }>;
};

export default async function PayrollPage({ searchParams }: PageProps) {
  const ctx = await requireTenantContext();
  const params = await searchParams;

  const canView = hasAnyPermission(ctx.permissions, [
    PERMISSIONS.PAYROLL_VIEW,
    PERMISSIONS.PAYROLL_TOTALS_ONLY,
    PERMISSIONS.PAYROLL_VIEW_AND_PROCESS,
  ]);
  if (!canView) {
    redirect("/dashboard");
  }

  const canProcessPermission = hasPermission(
    ctx.permissions,
    PERMISSIONS.PAYROLL_VIEW_AND_PROCESS,
  );
  const fiscalYear = await resolveWorkspaceFiscalYear(ctx.organizationId);
  const range = { from: fiscalYear.startDate, to: fiscalYear.endDate };
  const canProcess = canProcessPermission && !fiscalYear.isLocked;
  const totalsOnly =
    !canProcessPermission &&
    !hasPermission(ctx.permissions, PERMISSIONS.PAYROLL_VIEW) &&
    hasPermission(ctx.permissions, PERMISSIONS.PAYROLL_TOTALS_ONLY);
  const canSeePayslips =
    canProcessPermission ||
    hasPermission(ctx.permissions, PERMISSIONS.PAYROLL_VIEW);

  await ensureSystemPayComponents(ctx.organizationId);

  const [employees, components, payRuns] = await Promise.all([
    canSeePayslips
      ? listEmployees(ctx.organizationId)
      : Promise.resolve([]),
    listPayComponents(ctx.organizationId),
    listPayRuns(ctx.organizationId, range),
  ]);

  const activeEmployees = employees.filter((e) => e.status === "ACTIVE");

  let selectedRun: PayRunDto | null = null;
  let payslips: PayslipDto[] = [];
  const runId = params.run || payRuns[0]?.id;
  if (runId && canSeePayslips) {
    const detail = await getPayRun(ctx.organizationId, runId, {
      includePayslips: true,
    });
    if (detail && "payslips" in detail) {
      selectedRun = detail;
      payslips = detail.payslips;
    }
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Payroll</h1>
        <p className="text-muted-foreground">
          {fiscalYear.name} pay runs. Batch-calculate payslips, then post one
          summarised GL entry (Dr Salaries / Cr Tax, Pension, Net Payable).
        </p>
      </div>

      <Tabs defaultValue="runs">
        <TabsList>
          <TabsTrigger value="runs">Pay runs</TabsTrigger>
          {canSeePayslips ? (
            <TabsTrigger value="payslips">Payslips</TabsTrigger>
          ) : null}
          {canSeePayslips ? (
            <TabsTrigger value="employees">Employees</TabsTrigger>
          ) : null}
          <TabsTrigger value="components">Components</TabsTrigger>
          {canProcess ? <TabsTrigger value="run">New run</TabsTrigger> : null}
          {canProcess ? (
            <TabsTrigger value="hire">Add employee</TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="runs" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Pay runs</CardTitle>
              <CardDescription>
                {totalsOnly
                  ? "Totals only — individual employee detail is hidden for your role."
                  : "Calculate, review, and post summarised wage journals."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {payRuns.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No pay runs yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="border-b text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Run</th>
                        <th className="py-2 pr-3 font-medium">Period</th>
                        <th className="py-2 pr-3 font-medium">Pay date</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 pr-3 font-medium text-right">
                          Employees
                        </th>
                        <th className="py-2 pr-3 font-medium text-right">
                          Gross
                        </th>
                        <th className="py-2 pr-3 font-medium text-right">Net</th>
                        <th className="py-2 pr-3 font-medium">Journal</th>
                        <th className="py-2 font-medium" />
                      </tr>
                    </thead>
                    <tbody>
                      {payRuns.map((run) => (
                        <tr key={run.id} className="border-b last:border-0">
                          <td className="py-2 pr-3">
                            {canSeePayslips ? (
                              <Link
                                href={`/payroll?run=${run.id}`}
                                className="underline-offset-2 hover:underline"
                              >
                                {run.runNumber}
                              </Link>
                            ) : (
                              run.runNumber
                            )}
                          </td>
                          <td className="py-2 pr-3 text-muted-foreground">
                            {run.periodStart} → {run.periodEnd}
                          </td>
                          <td className="py-2 pr-3">{run.payDate}</td>
                          <td className="py-2 pr-3">
                            <Badge variant="secondary">{run.status}</Badge>
                          </td>
                          <td className="py-2 pr-3 text-right">
                            {run.employeeCount}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">
                            {run.grossTotal}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">
                            {run.netTotal}
                          </td>
                          <td className="py-2 pr-3">
                            {run.journalEntryNumber ?? "—"}
                          </td>
                          <td className="py-2 text-right">
                            {canProcess && run.status === "CALCULATED" ? (
                              <PostPayRunButton
                                payRunId={run.id}
                                runNumber={run.runNumber}
                              />
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {canSeePayslips ? (
          <TabsContent value="payslips" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>
                  Payslips
                  {selectedRun ? ` · ${selectedRun.runNumber}` : ""}
                </CardTitle>
                <CardDescription>
                  Download individual payslip PDFs. Select a run from the Pay
                  runs tab.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {payslips.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No payslips for this run.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-sm">
                      <thead className="border-b text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Payslip</th>
                          <th className="py-2 pr-3 font-medium">Employee</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 pr-3 font-medium text-right">
                            Gross
                          </th>
                          <th className="py-2 pr-3 font-medium text-right">
                            Tax
                          </th>
                          <th className="py-2 pr-3 font-medium text-right">
                            Pension
                          </th>
                          <th className="py-2 pr-3 font-medium text-right">
                            Net
                          </th>
                          <th className="py-2 font-medium" />
                        </tr>
                      </thead>
                      <tbody>
                        {payslips.map((slip) => (
                          <tr key={slip.id} className="border-b last:border-0">
                            <td className="py-2 pr-3">{slip.payslipNumber}</td>
                            <td className="py-2 pr-3">
                              {slip.employeeNumber} · {slip.employeeName}
                            </td>
                            <td className="py-2 pr-3">
                              <Badge variant="secondary">{slip.status}</Badge>
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums">
                              {slip.grossPay}
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums">
                              {slip.taxDeduction}
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums">
                              {slip.pensionDeduction}
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums">
                              {slip.netPay}
                            </td>
                            <td className="py-2 text-right">
                              <a
                                href={`/api/pdf/payslip/${slip.id}`}
                                className="text-sm underline-offset-2 hover:underline"
                              >
                                PDF
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {canSeePayslips ? (
          <TabsContent value="employees" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Employees</CardTitle>
                <CardDescription>
                  {employees.length} employee
                  {employees.length === 1 ? "" : "s"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {employees.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No employees yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-sm">
                      <thead className="border-b text-muted-foreground">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Number</th>
                          <th className="py-2 pr-3 font-medium">Name</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 pr-3 font-medium text-right">
                            Basic
                          </th>
                          <th className="py-2 pr-3 font-medium text-right">
                            Tax %
                          </th>
                          <th className="py-2 pr-3 font-medium text-right">
                            Pension %
                          </th>
                          <th className="py-2 font-medium">Hired</th>
                        </tr>
                      </thead>
                      <tbody>
                        {employees.map((employee) => (
                          <tr
                            key={employee.id}
                            className="border-b last:border-0"
                          >
                            <td className="py-2 pr-3">
                              {employee.employeeNumber}
                            </td>
                            <td className="py-2 pr-3">{employee.fullName}</td>
                            <td className="py-2 pr-3">
                              <Badge variant="secondary">
                                {employee.status}
                              </Badge>
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums">
                              {employee.basicSalary}
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums">
                              {employee.taxRatePercent}
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums">
                              {employee.pensionRatePercent}
                            </td>
                            <td className="py-2">{employee.hireDate}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        <TabsContent value="components" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Pay components</CardTitle>
              <CardDescription>
                System components (BASIC / TAX / PENSION / ER_PENSION) drive
                batch calculation.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-sm">
                  <thead className="border-b text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Code</th>
                      <th className="py-2 pr-3 font-medium">Name</th>
                      <th className="py-2 pr-3 font-medium">Kind</th>
                      <th className="py-2 font-medium">System</th>
                    </tr>
                  </thead>
                  <tbody>
                    {components.map((component) => (
                      <tr key={component.id} className="border-b last:border-0">
                        <td className="py-2 pr-3">{component.code}</td>
                        <td className="py-2 pr-3">{component.name}</td>
                        <td className="py-2 pr-3">{component.kind}</td>
                        <td className="py-2">
                          {component.isSystem ? "Yes" : "No"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {canProcess ? (
          <TabsContent value="run" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>New pay run</CardTitle>
                <CardDescription>
                  Calculates individual payslips. Post separately to write the
                  summarised GL journal.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <CreatePayRunForm employees={activeEmployees} />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}

        {canProcess ? (
          <TabsContent value="hire" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Add employee</CardTitle>
                <CardDescription>
                  Basic salary and withholding rates feed the next pay run.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <CreateEmployeeForm />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}
