import type { ParsedStatementRow } from "@/lib/banking/statement-parse";

export type ParsedPdfStatement = {
  bankName: string | null;
  accountName: string | null;
  accountNumber: string | null;
  currency: string | null;
  periodFrom: string | null;
  periodTo: string | null;
  openingBalance: string | null;
  closingBalance: string | null;
  rows: ParsedStatementRow[];
  warnings: string[];
};

const AMOUNT = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}`;
const DATE = String.raw`\d{2}[\/.\-]\d{2}[\/.\-]\d{4}`;

const TXN_RE = new RegExp(
  String.raw`(${DATE})\s+([\s\S]*?)\s+(${AMOUNT})\s+(${AMOUNT})\s+(${DATE})\s+(${AMOUNT})`,
  "g",
);

function toDateIso(raw: string): string | null {
  const match = raw.trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseAmount(raw: string): string | null {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,4})?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return n.toFixed(4);
}

function moneyNumber(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function cleanDescription(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .replace(/\s*\/\/\s*/g, " // ")
    .trim()
    .slice(0, 500);
}

function firstMatch(text: string, pattern: RegExp): string | null {
  const match = text.match(pattern);
  return match?.[1]?.trim() || null;
}

function normalizePdfText(text: string): string {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function statementBody(text: string): string {
  const headerIdx = text.search(/DATE\s+DESCRIPTION\s+DEBIT\s+CREDIT/i);
  const start = headerIdx >= 0 ? headerIdx : 0;
  const rest = text.slice(start);
  const end = rest.search(/\n\s*TOTALS\b|\n\s*ALERTZ\b/i);
  return end >= 0 ? rest.slice(0, end) : rest;
}

function externalIdFor(row: {
  transactionDate: string;
  description: string;
  amount: string;
  balance: string;
}): string {
  const desc = row.description.slice(0, 80);
  return `pdf:${row.transactionDate}:${row.amount}:${row.balance}:${desc}`;
}

/**
 * Parse bank-statement PDF text (Zenith-style debit/credit tables, plus
 * similar DATE / DESCRIPTION / DEBIT / CREDIT / VALUE DATE / BALANCE layouts).
 */
export function parsePdfStatementText(rawText: string): ParsedPdfStatement {
  const text = normalizePdfText(rawText);
  const warnings: string[] = [];

  const bankName = /ZENITH BANK/i.test(text)
    ? "Zenith Bank PLC"
    : firstMatch(text, /^([A-Z][A-Z0-9 .,&'-]{3,60}(?:BANK|PLC)[^\n]*)/m);

  const accountName = firstMatch(text, /ACCOUNT NAME:\s*([^\n]+?)(?:\s+Account Statement|\s*$)/i)
    ?.replace(/\s+Account Statement$/i, "")
    .trim() ?? null;
  const accountNumber =
    firstMatch(text, /ACCOUNT\s*No\.?\s*:?\s*([0-9]{6,20})/i) ??
    firstMatch(text, /ACCOUNT\s*NUMBER\s*:?\s*([0-9]{6,20})/i);
  const currency = firstMatch(text, /CURRENCY:\s*([A-Z]{3})/i);
  const periodFromRaw = firstMatch(
    text,
    /Period:\s*(\d{2}[\/.\-]\d{2}[\/.\-]\d{4})\s*(?:TO|-|–)\s*\d{2}[\/.\-]\d{2}[\/.\-]\d{4}/i,
  );
  const periodToRaw = firstMatch(
    text,
    /Period:\s*\d{2}[\/.\-]\d{2}[\/.\-]\d{4}\s*(?:TO|-|–)\s*(\d{2}[\/.\-]\d{2}[\/.\-]\d{4})/i,
  );

  const openingRaw =
    firstMatch(
      text,
      new RegExp(
        String.raw`Opening Balance\s+(?:${AMOUNT}\s+){0,2}(${AMOUNT})`,
        "i",
      ),
    ) ?? null;

  const body = statementBody(text);
  const rows: ParsedStatementRow[] = [];
  const balances: string[] = [];

  TXN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TXN_RE.exec(body))) {
    const date = toDateIso(match[1] ?? "");
    const description = cleanDescription(match[2] ?? "");
    const debit = parseAmount(match[3] ?? "");
    const credit = parseAmount(match[4] ?? "");
    const balance = parseAmount(match[6] ?? "");
    if (!date || !debit || !credit || !balance) continue;
    if (/^opening balance$/i.test(description)) continue;
    if (/^totals?\b/i.test(description)) continue;

    const debitN = Number(debit);
    const creditN = Number(credit);
    if (debitN === 0 && creditN === 0) continue;

    let amount: string;
    if (debitN !== 0 && creditN === 0) {
      amount = (-Math.abs(debitN)).toFixed(4);
    } else if (creditN !== 0 && debitN === 0) {
      amount = Math.abs(creditN).toFixed(4);
    } else {
      warnings.push(
        `Skipped a line on ${date} because both debit and credit were present.`,
      );
      continue;
    }

    const row: ParsedStatementRow = {
      transactionDate: date,
      description: description || "Statement line",
      amount,
      reference: null,
      externalId: externalIdFor({
        transactionDate: date,
        description: description || "Statement line",
        amount,
        balance,
      }),
    };
    rows.push(row);
    balances.push(balance);
  }

  const openingBalance = openingRaw ? parseAmount(openingRaw) : null;
  const closingBalance =
    balances.at(-1) ??
    parseAmount(
      firstMatch(
        text,
        new RegExp(
          String.raw`TOTAL \(CLEARED \+ UNCLEARED\)[\s\S]*?(${AMOUNT})\s*$`,
          "im",
        ),
      ) ?? "",
    );

  if (openingBalance && rows.length > 0) {
    let running = moneyNumber(openingBalance) ?? 0;
    for (let i = 0; i < rows.length; i += 1) {
      running += Number(rows[i]!.amount);
      const expected = moneyNumber(balances[i] ?? null);
      if (expected !== null && Math.abs(running - expected) > 0.02) {
        warnings.push(
          `Running balance check failed after ${rows[i]!.transactionDate} · ${rows[i]!.description}.`,
        );
        break;
      }
    }
  }

  if (rows.length === 0) {
    warnings.push("No transaction rows were found in the PDF text.");
  }

  return {
    bankName,
    accountName,
    accountNumber,
    currency,
    periodFrom: periodFromRaw ? toDateIso(periodFromRaw) : null,
    periodTo: periodToRaw ? toDateIso(periodToRaw) : null,
    openingBalance,
    closingBalance: closingBalance ?? null,
    rows,
    warnings,
  };
}
