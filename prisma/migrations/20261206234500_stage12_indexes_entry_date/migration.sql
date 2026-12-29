-- Stage 12: denormalize JournalLine.entryDate + composite indexes for ledger scale.

-- Add column nullable first so existing rows can be backfilled.
ALTER TABLE "JournalLine" ADD COLUMN "entryDate" DATE;

UPDATE "JournalLine" jl
SET "entryDate" = je."entryDate"
FROM "JournalEntry" je
WHERE je.id = jl."journalEntryId";

ALTER TABLE "JournalLine" ALTER COLUMN "entryDate" SET NOT NULL;

-- JournalEntry: posted/status + date range scans
CREATE INDEX "JournalEntry_organizationId_status_entryDate_idx"
  ON "JournalEntry"("organizationId", "status", "entryDate");

-- JournalLine: account ledger + date filters without joining entry for dates
CREATE INDEX "JournalLine_organizationId_accountId_entryDate_idx"
  ON "JournalLine"("organizationId", "accountId", "entryDate");

CREATE INDEX "JournalLine_organizationId_entryDate_idx"
  ON "JournalLine"("organizationId", "entryDate");
