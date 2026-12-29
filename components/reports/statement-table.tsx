import Link from "next/link";

import type { StatementLineDto } from "@/lib/services/reportService";

type Props = {
  lines: StatementLineDto[];
  emptyLabel?: string;
};

export function StatementTable({ lines, emptyLabel = "No balances." }: Props) {
  if (lines.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-left text-sm">
        <thead className="border-b text-muted-foreground">
          <tr>
            <th className="py-2 pr-3 font-medium">Code</th>
            <th className="py-2 pr-3 font-medium">Account</th>
            <th className="py-2 font-medium text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={`${line.accountId}-${line.code}`} className="border-b last:border-0">
              <td className="py-1.5 pr-3 tabular-nums">
                <Link
                  href={`/accounts/${line.accountId}`}
                  className="underline-offset-2 hover:underline"
                >
                  {line.code}
                </Link>
              </td>
              <td
                className={`py-1.5 pr-3 ${line.isHeader ? "font-medium" : ""}`}
                style={{ paddingLeft: `${line.depth * 12}px` }}
              >
                <Link
                  href={`/accounts/${line.accountId}`}
                  className="underline-offset-2 hover:underline"
                >
                  {line.name}
                </Link>
              </td>
              <td className="py-1.5 text-right tabular-nums">{line.amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
