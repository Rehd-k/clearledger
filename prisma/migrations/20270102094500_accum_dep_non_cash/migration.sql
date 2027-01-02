-- Accumulated depreciation is a non-cash investing contra, not a cash investing movement.
UPDATE "Account"
SET "cashFlowClass" = 'NON_CASH'
WHERE code = '1520'
   OR name ILIKE '%accumulated depreciation%';
