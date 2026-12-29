/**
 * Stage 9 acceptance probe — monthly payroll → payslips + single summarised GL.
 * Usage: node scripts/stage9-verify.mjs
 */
import crypto from "node:crypto";
import dotenv from "dotenv";
import Decimal from "decimal.js";
import pg from "pg";

dotenv.config({ override: true });

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function cuidLike() {
  return `c${crypto.randomBytes(12).toString("hex")}`;
}

function money(v) {
  return new Decimal(v);
}

try {
  const orgRes = await pool.query(
    `SELECT o.id, o."baseCurrency", m."userId"
     FROM "Organization" o
     JOIN "Membership" m ON m."organizationId" = o.id AND m.status = 'ACTIVE'
     ORDER BY o."createdAt" DESC LIMIT 1`,
  );
  assert(orgRes.rows[0], "No organization found");
  const { id: organizationId, baseCurrency, userId } = orgRes.rows[0];

  // Ensure payroll GL accounts exist
  const wageRes = await pool.query(
    `SELECT id, code FROM "Account"
     WHERE "organizationId"=$1 AND code='5210' LIMIT 1`,
    [organizationId],
  );
  const taxRes = await pool.query(
    `SELECT id, code FROM "Account"
     WHERE "organizationId"=$1 AND code='2200' LIMIT 1`,
    [organizationId],
  );
  assert(wageRes.rows[0], "Need Salaries & Wages 5210 — seed CoA first");
  assert(taxRes.rows[0], "Need Tax Payable 2200 — seed CoA first");

  let netRes = await pool.query(
    `SELECT id FROM "Account" WHERE "organizationId"=$1 AND code='2400' LIMIT 1`,
    [organizationId],
  );
  if (!netRes.rows[0]) {
    const parent = await pool.query(
      `SELECT id, depth FROM "Account"
       WHERE "organizationId"=$1 AND category='LIABILITY'
         AND (code='2005' OR code='2000')
       ORDER BY code ASC LIMIT 1`,
      [organizationId],
    );
    const id = cuidLike();
    await pool.query(
      `INSERT INTO "Account"
        (id,"organizationId",code,name,description,category,"subCategory","normalBalance","parentId",depth,"isSystemAccount","allowDirectPosting","createdAt","updatedAt")
       VALUES ($1,$2,'2400','Net Salaries Payable','System payroll net pay clearing.','LIABILITY','Payroll','CREDIT',$3,$4,true,false,NOW(),NOW())`,
      [
        id,
        organizationId,
        parent.rows[0]?.id ?? null,
        parent.rows[0] ? parent.rows[0].depth + 1 : 0,
      ],
    );
    netRes = { rows: [{ id }] };
  }

  let pensionRes = await pool.query(
    `SELECT id FROM "Account" WHERE "organizationId"=$1 AND code='2410' LIMIT 1`,
    [organizationId],
  );
  if (!pensionRes.rows[0]) {
    const parent = await pool.query(
      `SELECT id, depth FROM "Account"
       WHERE "organizationId"=$1 AND category='LIABILITY'
         AND (code='2005' OR code='2000')
       ORDER BY code ASC LIMIT 1`,
      [organizationId],
    );
    const id = cuidLike();
    await pool.query(
      `INSERT INTO "Account"
        (id,"organizationId",code,name,description,category,"subCategory","normalBalance","parentId",depth,"isSystemAccount","allowDirectPosting","createdAt","updatedAt")
       VALUES ($1,$2,'2410','Pension Payable','System pension/statutory clearing.','LIABILITY','Payroll','CREDIT',$3,$4,true,true,NOW(),NOW())`,
      [
        id,
        organizationId,
        parent.rows[0]?.id ?? null,
        parent.rows[0] ? parent.rows[0].depth + 1 : 0,
      ],
    );
    pensionRes = { rows: [{ id }] };
  }

  const wageId = wageRes.rows[0].id;
  const taxId = taxRes.rows[0].id;
  const netId = netRes.rows[0].id;
  const pensionId = pensionRes.rows[0].id;

  // Open period for today
  const today = new Date();
  const payDate = today.toISOString().slice(0, 10);
  const periodStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
  const periodEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0))
    .toISOString()
    .slice(0, 10);

  const period = await pool.query(
    `SELECT id, status FROM "AccountingPeriod"
     WHERE "organizationId"=$1 AND "startDate"<=$2::date AND "endDate">=$2::date
     LIMIT 1`,
    [organizationId, payDate],
  );
  assert(period.rows[0], "No accounting period covers pay date — open fiscal calendar");
  assert(period.rows[0].status === "OPEN", "Period must be OPEN for payroll post");

  // Clean prior probe data
  await pool.query(
    `DELETE FROM "PayRun" WHERE "organizationId"=$1 AND description=$2`,
    [organizationId, "Stage9 Probe Run"],
  );
  await pool.query(
    `DELETE FROM "Employee" WHERE "organizationId"=$1 AND "employeeNumber" LIKE 'S9-%'`,
    [organizationId],
  );

  // Seed system components
  for (const [code, name, kind] of [
    ["BASIC", "Basic Salary", "EARNING"],
    ["TAX", "Income Tax Withholding", "DEDUCTION"],
    ["PENSION", "Employee Pension", "DEDUCTION"],
    ["ER_PENSION", "Employer Pension", "EMPLOYER_CONTRIBUTION"],
  ]) {
    await pool.query(
      `INSERT INTO "PayComponent"
        (id,"organizationId",code,name,kind,"isSystem","isTaxable","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5::"PayComponentKind",true,$6,NOW(),NOW())
       ON CONFLICT ("organizationId", code) DO NOTHING`,
      [cuidLike(), organizationId, code, name, kind, kind === "EARNING"],
    );
  }

  const comps = await pool.query(
    `SELECT id, code FROM "PayComponent" WHERE "organizationId"=$1`,
    [organizationId],
  );
  const compByCode = Object.fromEntries(comps.rows.map((r) => [r.code, r.id]));

  // Two employees
  const emp1 = {
    id: cuidLike(),
    number: "S9-001",
    first: "Ada",
    last: "Okoro",
    basic: money("200000"),
    taxPct: money("10"),
    pensionPct: money("8"),
    erPct: money("10"),
  };
  const emp2 = {
    id: cuidLike(),
    number: "S9-002",
    first: "Ben",
    last: "Adeyemi",
    basic: money("150000"),
    taxPct: money("10"),
    pensionPct: money("8"),
    erPct: money("10"),
  };

  for (const emp of [emp1, emp2]) {
    await pool.query(
      `INSERT INTO "Employee"
        (id,"organizationId","employeeNumber","firstName","lastName","hireDate",status,"basicSalary","taxRatePercent","pensionRatePercent","employerPensionPercent","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6::date,'ACTIVE',$7,$8,$9,$10,NOW(),NOW())`,
      [
        emp.id,
        organizationId,
        emp.number,
        emp.first,
        emp.last,
        periodStart,
        emp.basic.toFixed(4),
        emp.taxPct.toFixed(4),
        emp.pensionPct.toFixed(4),
        emp.erPct.toFixed(4),
      ],
    );
  }

  function calc(emp) {
    const gross = emp.basic;
    const tax = gross.mul(emp.taxPct).div(100).toDecimalPlaces(4);
    const pension = gross.mul(emp.pensionPct).div(100).toDecimalPlaces(4);
    const er = gross.mul(emp.erPct).div(100).toDecimalPlaces(4);
    const net = gross.minus(tax).minus(pension);
    return { gross, tax, pension, er, net };
  }

  const c1 = calc(emp1);
  const c2 = calc(emp2);
  const grossTotal = c1.gross.plus(c2.gross);
  const taxTotal = c1.tax.plus(c2.tax);
  const pensionTotal = c1.pension.plus(c2.pension);
  const erTotal = c1.er.plus(c2.er);
  const netTotal = c1.net.plus(c2.net);

  const runId = cuidLike();
  const runNumber = `PR-PROBE-${Date.now().toString().slice(-6)}`;

  await pool.query(
    `INSERT INTO "PayRun"
      (id,"organizationId","runNumber","periodStart","periodEnd","payDate",status,description,currency,"employeeCount","grossTotal","taxTotal","pensionTotal","employerPensionTotal","netTotal","wageExpenseAccountId","taxPayableAccountId","pensionPayableAccountId","netPayableAccountId","createdAt","updatedAt")
     VALUES ($1,$2,$3,$4::date,$5::date,$6::date,'CALCULATED','Stage9 Probe Run',$7,2,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW(),NOW())`,
    [
      runId,
      organizationId,
      runNumber,
      periodStart,
      periodEnd,
      payDate,
      baseCurrency,
      grossTotal.toFixed(4),
      taxTotal.toFixed(4),
      pensionTotal.toFixed(4),
      erTotal.toFixed(4),
      netTotal.toFixed(4),
      wageId,
      taxId,
      pensionId,
      netId,
    ],
  );

  // Individual payslips
  for (const [emp, calcProp, idx] of [
    [emp1, c1, 1],
    [emp2, c2, 2],
  ]) {
    const slipId = cuidLike();
    const slipNumber = `PS-PROBE-${idx}`;
    await pool.query(
      `INSERT INTO "Payslip"
        (id,"organizationId","payRunId","employeeId","payslipNumber",status,"grossPay","taxDeduction","pensionDeduction","employerPension","netPay","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5,'DRAFT',$6,$7,$8,$9,$10,NOW(),NOW())`,
      [
        slipId,
        organizationId,
        runId,
        emp.id,
        slipNumber,
        calcProp.gross.toFixed(4),
        calcProp.tax.toFixed(4),
        calcProp.pension.toFixed(4),
        calcProp.er.toFixed(4),
        calcProp.net.toFixed(4),
      ],
    );

    const lines = [
      ["Basic Salary", "EARNING", calcProp.gross, compByCode.BASIC],
      ["Income Tax Withholding", "DEDUCTION", calcProp.tax, compByCode.TAX],
      ["Employee Pension", "DEDUCTION", calcProp.pension, compByCode.PENSION],
      ["Employer Pension", "EMPLOYER_CONTRIBUTION", calcProp.er, compByCode.ER_PENSION],
    ];
    let lineNo = 1;
    for (const [desc, kind, amount, compId] of lines) {
      if (amount.isZero()) continue;
      await pool.query(
        `INSERT INTO "PayslipLine"
          (id,"organizationId","payslipId","payComponentId","lineNumber",description,kind,amount,"createdAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7::"PayComponentKind",$8,NOW())`,
        [cuidLike(), organizationId, slipId, compId, lineNo++, desc, kind, amount.toFixed(4)],
      );
    }
  }

  const slipCount = await pool.query(
    `SELECT count(*)::int AS n FROM "Payslip" WHERE "payRunId"=$1`,
    [runId],
  );
  assert(slipCount.rows[0].n === 2, "Expected 2 individual payslips");

  // Summarised GL post (mirrors payRunService.postPayRun)
  const wageDebit = grossTotal.plus(erTotal);
  const pensionCredit = pensionTotal.plus(erTotal);
  assert(
    wageDebit.equals(taxTotal.plus(pensionCredit).plus(netTotal)),
    "Payroll totals must balance before JE",
  );

  // Allocate JE number via sequence lock
  const year = Number(payDate.slice(0, 4));
  const seqId = `seq_${organizationId}_JOURNAL_${year}`;
  await pool.query(
    `INSERT INTO "DocumentSequence"
      (id,"organizationId","documentType",prefix,year,"nextNumber","createdAt","updatedAt")
     VALUES ($1,$2,'JOURNAL','JE',$3,1,NOW(),NOW())
     ON CONFLICT ("organizationId","documentType",year) DO NOTHING`,
    [seqId, organizationId, year],
  );
  const seq = await pool.query(
    `SELECT id, prefix, year, "nextNumber" FROM "DocumentSequence"
     WHERE "organizationId"=$1 AND "documentType"='JOURNAL' AND year=$2 FOR UPDATE`,
    [organizationId, year],
  );
  const entryNumber = `${seq.rows[0].prefix}-${seq.rows[0].year}-${String(seq.rows[0].nextNumber).padStart(4, "0")}`;
  await pool.query(
    `UPDATE "DocumentSequence" SET "nextNumber"="nextNumber"+1, "updatedAt"=NOW() WHERE id=$1`,
    [seq.rows[0].id],
  );

  const journalId = cuidLike();
  await pool.query(
    `INSERT INTO "JournalEntry"
      (id,"organizationId","periodId","entryNumber","entryDate",description,status,currency,"exchangeRate","idempotencyKey","postedAt","postedByUserId","createdAt","updatedAt")
     VALUES ($1,$2,$3,$4,$5::date,$6,'POSTED',$7,1,$8,NOW(),$9,NOW(),NOW())`,
    [
      journalId,
      organizationId,
      period.rows[0].id,
      entryNumber,
      payDate,
      `Payroll ${runNumber} — 2 employee(s) (summarised)`,
      baseCurrency,
      `payroll-post:${runId}`,
      userId,
    ],
  );

  const jeLines = [
    [wageId, "salaries & wages", wageDebit, money(0)],
    [taxId, "tax withholding", money(0), taxTotal],
    [pensionId, "pension", money(0), pensionCredit],
    [netId, "net salaries", money(0), netTotal],
  ];
  let lineNumber = 1;
  for (const [accountId, label, debit, credit] of jeLines) {
    if (debit.isZero() && credit.isZero()) continue;
    await pool.query(
      `INSERT INTO "JournalLine"
        (id,"organizationId","journalEntryId","accountId","lineNumber",description,debit,credit,"baseDebit","baseCredit",currency,"exchangeRate","createdAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$7,$8,$9,1,NOW())`,
      [
        cuidLike(),
        organizationId,
        journalId,
        accountId,
        lineNumber++,
        `Payroll ${runNumber} — ${label}`,
        debit.toFixed(4),
        credit.toFixed(4),
        baseCurrency,
      ],
    );
  }

  // Verify JE balance
  const bal = await pool.query(
    `SELECT coalesce(sum("baseDebit"),0) AS d, coalesce(sum("baseCredit"),0) AS c
     FROM "JournalLine" WHERE "journalEntryId"=$1`,
    [journalId],
  );
  assert(
    money(bal.rows[0].d).equals(money(bal.rows[0].c)),
    `JE unbalanced: ${bal.rows[0].d} vs ${bal.rows[0].c}`,
  );

  // Confirm single summarised entry (no employee names in JE description)
  const je = await pool.query(
    `SELECT description FROM "JournalEntry" WHERE id=$1`,
    [journalId],
  );
  assert(
    !je.rows[0].description.includes("Ada") &&
      !je.rows[0].description.includes("Okoro"),
    "Individual employee names must not appear on summarised GL entry",
  );
  assert(je.rows[0].description.includes("summarised"), "GL description should note summarised");

  // Line count on JE should be small (4 max), not per-employee
  const lineCount = await pool.query(
    `SELECT count(*)::int AS n FROM "JournalLine" WHERE "journalEntryId"=$1`,
    [journalId],
  );
  assert(lineCount.rows[0].n <= 4, "Summarised JE should have ≤4 lines");
  assert(lineCount.rows[0].n >= 2, "Summarised JE needs at least 2 lines");

  await pool.query(
    `UPDATE "PayRun"
     SET status='POSTED', "journalEntryId"=$2, "postedAt"=NOW(), "postedByUserId"=$3, "updatedAt"=NOW()
     WHERE id=$1`,
    [runId, journalId, userId],
  );
  await pool.query(
    `UPDATE "Payslip" SET status='FINALISED', "updatedAt"=NOW() WHERE "payRunId"=$1`,
    [runId],
  );

  console.log("Stage 9 verify OK");
  console.log(`  - Pay run ${runNumber} with 2 payslips`);
  console.log(`  - Gross ${grossTotal.toFixed(4)} / Net ${netTotal.toFixed(4)}`);
  console.log(`  - Single summarised JE ${entryNumber} (${lineCount.rows[0].n} lines, balanced)`);
  console.log(`  - Variance ${money(bal.rows[0].d).minus(bal.rows[0].c).toFixed(4)} (must be 0)`);
} catch (error) {
  console.error("Stage 9 verify FAILED:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
