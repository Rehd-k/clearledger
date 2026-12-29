import { Badge } from "@/components/ui/badge";

type Props = {
  fiscalYearName: string;
  startDateIso: string;
  endDateIso: string;
  isLocked: boolean;
};

export function FiscalYearLockBanner({
  fiscalYearName,
  startDateIso,
  endDateIso,
  isLocked,
}: Props) {
  if (!isLocked) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-950 dark:text-amber-100">
      <Badge
        variant="outline"
        className="border-amber-500/40 bg-background/60 text-amber-900 dark:text-amber-100"
      >
        View only
      </Badge>
      <p>
        <span className="font-medium">{fiscalYearName}</span> ({startDateIso} →{" "}
        {endDateIso}) is locked. You can browse entries and reports for this
        year, but posting and edits are disabled.
      </p>
    </div>
  );
}
