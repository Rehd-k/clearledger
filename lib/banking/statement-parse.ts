import Papa from "papaparse";

export type ParsedStatementRow = {
  transactionDate: string;
  description: string;
  /** Signed: positive deposit, negative withdrawal. */
  amount: string;
  reference: string | null;
  externalId: string | null;
};

export type CsvColumnMapping = {
  date: string;
  description: string;
  amount?: string | null;
  debit?: string | null;
  credit?: string | null;
  reference?: string | null;
  externalId?: string | null;
  /** When true, flip CSV amount signs (some banks use + for withdrawals). */
  invertAmount?: boolean;
};

function toDateIso(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }

  // YYYYMMDD or YYYYMMDDHHMMSS (OFX)
  if (/^\d{8}/.test(trimmed)) {
    return `${trimmed.slice(0, 4)}-${trimmed.slice(4, 6)}-${trimmed.slice(6, 8)}`;
  }

  // DD/MM/YYYY or MM/DD/YYYY — prefer ISO-like parse via Date when unambiguous
  const slash = trimmed.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    const y = Number(slash[3]);
    // If first > 12 → day/month; if second > 12 → month/day; else assume day/month
    let day: number;
    let month: number;
    if (a > 12) {
      day = a;
      month = b;
    } else if (b > 12) {
      month = a;
      day = b;
    } else {
      day = a;
      month = b;
    }
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function parseAmount(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/,/g, "")
    .replace(/^\((.*)\)$/, "-$1")
    .replace(/[^0-9.\-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return n.toFixed(4);
}

function cell(row: Record<string, string>, key: string | null | undefined): string {
  if (!key) return "";
  return (row[key] ?? "").toString();
}

export function previewCsv(text: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });
  const headers = result.meta.fields?.filter(Boolean) ?? [];
  const rows = (result.data ?? []).slice(0, 8).map((row) => {
    const out: Record<string, string> = {};
    for (const h of headers) out[h] = (row[h] ?? "").toString();
    return out;
  });
  return { headers, rows };
}

export function parseCsvStatement(
  text: string,
  mapping: CsvColumnMapping,
): ParsedStatementRow[] {
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  const invert = Boolean(mapping.invertAmount);
  const rows: ParsedStatementRow[] = [];

  for (const row of result.data ?? []) {
    const dateRaw = cell(row, mapping.date);
    const date = toDateIso(dateRaw);
    if (!date) continue;

    const description = cell(row, mapping.description).trim() || "Statement line";
    let amount: string | null = null;

    if (mapping.amount) {
      amount = parseAmount(cell(row, mapping.amount));
    } else {
      const debit = parseAmount(cell(row, mapping.debit));
      const credit = parseAmount(cell(row, mapping.credit));
      if (debit && Number(debit) !== 0) {
        amount = (-Math.abs(Number(debit))).toFixed(4);
      } else if (credit && Number(credit) !== 0) {
        amount = Math.abs(Number(credit)).toFixed(4);
      }
    }

    if (!amount || Number(amount) === 0) continue;
    if (invert) {
      amount = (-Number(amount)).toFixed(4);
    }

    const reference = cell(row, mapping.reference).trim() || null;
    const externalId = cell(row, mapping.externalId).trim() || null;

    rows.push({
      transactionDate: date,
      description,
      amount,
      reference,
      externalId,
    });
  }

  return rows;
}

/** Minimal OFX / QFX STMTTRN extractor (SGML or XML-ish). */
export function parseOfxStatement(text: string): ParsedStatementRow[] {
  const blocks = text.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi) ?? [];
  const rows: ParsedStatementRow[] = [];

  for (const block of blocks) {
    const get = (tag: string) => {
      const m = block.match(new RegExp(`<${tag}>([^<\\r\\n]+)`, "i"));
      return m?.[1]?.trim() ?? "";
    };

    const date = toDateIso(get("DTPOSTED"));
    const amount = parseAmount(get("TRNAMT"));
    if (!date || !amount || Number(amount) === 0) continue;

    const name = get("NAME") || get("MEMO") || "OFX transaction";
    const memo = get("MEMO");
    const description =
      memo && memo !== name ? `${name} — ${memo}` : name;

    rows.push({
      transactionDate: date,
      description,
      amount,
      reference: get("CHECKNUM") || null,
      externalId: get("FITID") || null,
    });
  }

  return rows;
}
