import type { ComparativeLineDto } from "@/lib/services/statutoryReportService";

export function ComparativeStatementTable({
  lines,
  currentLabel,
  priorLabel,
  emptyLabel = "No balances.",
}: {
  lines: ComparativeLineDto[];
  currentLabel: string;
  priorLabel: string;
  emptyLabel?: string;
}) {
  if (lines.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="border-b text-muted-foreground">
          <tr>
            <th className="py-2 pr-3 font-medium">Code</th>
            <th className="py-2 pr-3 font-medium">Line</th>
            <th className="py-2 pr-3 text-right font-medium">{currentLabel}</th>
            <th className="py-2 text-right font-medium">{priorLabel}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={`${line.key}-${line.code}`} className="border-b last:border-0">
              <td className="py-1.5 pr-3 tabular-nums">{line.code}</td>
              <td
                className={`py-1.5 pr-3 ${line.isHeader ? "font-medium" : ""}`}
                style={{ paddingLeft: `${line.depth * 8}px` }}
              >
                {line.name}
              </td>
              <td className="py-1.5 pr-3 text-right tabular-nums">{line.current}</td>
              <td className="py-1.5 text-right tabular-nums">{line.prior}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
