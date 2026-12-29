"use client";

import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { AnalyticsDto } from "@/lib/services/reportService";

const COLORS = ["#0f766e", "#b45309", "#1d4ed8", "#be123c", "#4338ca", "#047857", "#a16207", "#7c3aed"];

type Props = {
  analytics: AnalyticsDto;
};

export function AnalyticsCharts({ analytics }: Props) {
  const incomeExpense = analytics.incomeVsExpense.map((row) => ({
    label: row.label,
    income: Number(row.income),
    expense: Number(row.expense),
  }));

  const expensePie = analytics.expenseBreakdown.map((row) => ({
    name: row.name,
    value: Number(row.amount),
    accountId: row.accountId,
  }));

  const waterfall = analytics.cashFlowWaterfall.map((row) => ({
    name: row.name.length > 28 ? `${row.name.slice(0, 26)}…` : row.name,
    amount: Number(row.amount),
  }));

  const topBars = [
    ...analytics.topRevenue.map((r) => ({
      name: r.code,
      fullName: r.name,
      accountId: r.accountId,
      amount: Number(r.amount),
      kind: "Revenue",
    })),
    ...analytics.topExpenses.map((r) => ({
      name: r.code,
      fullName: r.name,
      accountId: r.accountId,
      amount: Number(r.amount),
      kind: "Expense",
    })),
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-2 rounded-xl border p-4">
        <h3 className="text-sm font-medium">Income vs expense trend</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={incomeExpense}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="income" stroke="#0f766e" strokeWidth={2} />
              <Line type="monotone" dataKey="expense" stroke="#b45309" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border p-4">
        <h3 className="text-sm font-medium">Expense breakdown</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={expensePie}
                dataKey="value"
                nameKey="name"
                outerRadius={90}
                label={false}
              >
                {expensePie.map((entry, index) => (
                  <Cell key={entry.accountId} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="space-y-1 text-xs text-muted-foreground">
          {analytics.expenseBreakdown.map((row) => (
            <li key={row.accountId}>
              <Link
                href={`/accounts/${row.accountId}`}
                className="underline-offset-2 hover:underline"
              >
                {row.name}
              </Link>{" "}
              · {row.amount}
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-2 rounded-xl border p-4">
        <h3 className="text-sm font-medium">Top revenue &amp; expenses</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topBars}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(value) =>
                  typeof value === "number" ? value.toFixed(2) : String(value ?? "")
                }
                labelFormatter={(_, payload) => {
                  const item = payload?.[0]?.payload as
                    | { fullName?: string; kind?: string }
                    | undefined;
                  return item ? `${item.kind}: ${item.fullName}` : "";
                }}
              />
              <Bar dataKey="amount" fill="#1d4ed8" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-muted-foreground">
          Click an account name in the expense list to open its dashboard.
        </p>
      </div>

      <div className="space-y-2 rounded-xl border p-4">
        <h3 className="text-sm font-medium">Cash flow waterfall</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={waterfall}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fontSize: 9 }} interval={0} angle={-25} textAnchor="end" height={70} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="amount" fill="#0f766e" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-muted-foreground">
          TB totals {analytics.trialBalanceTotals.debit} /{" "}
          {analytics.trialBalanceTotals.credit}{" "}
          {analytics.trialBalanceTotals.balanced ? "(balanced)" : "(out of balance)"} ·
          Net income {analytics.netIncome}
        </p>
      </div>
    </div>
  );
}
