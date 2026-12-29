export type WorkspaceFiscalYearOption = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isClosed: boolean;
  /** Previous / closed years are view-only in the workspace. */
  isLocked: boolean;
};

export type WorkspaceFiscalYear = {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  startDateIso: string;
  endDateIso: string;
  isClosed: boolean;
  /** True when the selected year is view-only (closed or prior to current FY). */
  isLocked: boolean;
  /** Fiscal year that contains today (posting home). */
  currentId: string;
  options: WorkspaceFiscalYearOption[];
};
