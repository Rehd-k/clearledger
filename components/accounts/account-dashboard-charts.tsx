"use client";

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

import type {
  AccountBalancePointDto,
  AccountCounterpartDto,
  AccountMonthlyPointDto,
} from "@/lib/services/accountDashboardService";

const COLORS = [
  "#0f766e",
  "#b45309",
  "#1d4ed8",
  "#be123c",
  "#4338ca",
  "#047857",
  "#a16207",
  "#7c3aed",
];

const PIE_LIMIT = 8;

type Props = {
  balanceSeries: AccountBalancePointDto[];
  monthly: AccountMonthlyPointDto[];
  sources: AccountCounterpartDto[];
  destinations: AccountCounterpartDto[];
};

function pieRows(rows: AccountCounterpartDto[]) {
  if (rows.length <= PIE_LIMIT) {
    return rows.map((row) => ({
      accountId: row.accountId,
      name: `${row.code} ${row.name}`,
      value: Number(row.amount),
    }));
  }
  const head = rows.slice(0, PIE_LIMIT);
  const other = rows
    .slice(PIE_LIMIT)
    .reduce((sum, row) => sum + Number(row.amount), 0);
  return [
    ...head.map((row) => ({
      accountId: row.accountId,
      name: `${row.code} ${row.name}`,
      value: Number(row.amount),
    })),
    { accountId: "other", name: "Other", value: other },
  ];
}

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
      {label}
    </div>
  );
}

export function AccountDashboardCharts({
  balanceSeries,
  monthly,
  sources,
  destinations,
}: Props) {
  const balanceData = balanceSeries.map((row) => ({
    date: row.date,
    balance: Number(row.balance),
  }));
  const monthlyData = monthly.map((row) => ({
    label: row.label,
    moneyIn: Number(row.moneyIn),
    moneyOut: Number(row.moneyOut),
  }));
  const sourcePie = pieRows(sources);
  const destinationPie = pieRows(destinations);
  const hasMonthlyActivity = monthlyData.some(
    (row) => row.moneyIn !== 0 || row.moneyOut !== 0,
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-2 rounded-xl border p-4">
        <h3 className="text-sm font-medium">Running balance</h3>
        {balanceData.length === 0 ? (
          <EmptyChart label="No balance points in this range." />
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={balanceData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="balance"
                  stroke="#0f766e"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="space-y-2 rounded-xl border p-4">
        <h3 className="text-sm font-medium">Money in vs money out</h3>
        {!hasMonthlyActivity ? (
          <EmptyChart label="No posted movement in this range." />
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="moneyIn" name="Money in" fill="#0f766e" />
                <Bar dataKey="moneyOut" name="Money out" fill="#b45309" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="space-y-2 rounded-xl border p-4">
        <h3 className="text-sm font-medium">Where it came from</h3>
        {sourcePie.length === 0 ? (
          <EmptyChart label="No incoming counterpart accounts in this range." />
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={sourcePie}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={90}
                  label={false}
                >
                  {sourcePie.map((entry, index) => (
                    <Cell
                      key={entry.accountId}
                      fill={COLORS[index % COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="space-y-2 rounded-xl border p-4">
        <h3 className="text-sm font-medium">Where it went</h3>
        {destinationPie.length === 0 ? (
          <EmptyChart label="No outgoing counterpart accounts in this range." />
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={destinationPie}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={90}
                  label={false}
                >
                  {destinationPie.map((entry, index) => (
                    <Cell
                      key={entry.accountId}
                      fill={COLORS[index % COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
