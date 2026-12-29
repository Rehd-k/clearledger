"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";

import {
  extractPdfStatementAction,
  importReviewedStatementAction,
  type BankingActionState,
} from "@/app/actions/banking";
import { StatementFileDropzone } from "@/components/banking/statement-file-dropzone";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { suggestOffsetAccountId } from "@/lib/banking/statement-suggest";
import type { AccountOption } from "@/lib/services/accountOptions";
import type { BankAccountDto } from "@/lib/services/bankAccountService";

const PDF_MAX_BYTES = 5 * 1024 * 1024;
const PDF_ACCEPT = { "application/pdf": [".pdf"] };

const initialState: BankingActionState = { ok: false };

type ReviewRow = {
  key: string;
  include: boolean;
  transactionDate: string;
  description: string;
  amount: string;
  reference: string | null;
  externalId: string | null;
  offsetAccountId: string;
};

type Props = {
  bankAccounts: BankAccountDto[];
  offsetAccounts: AccountOption[];
  reconciliationId?: string | null;
  defaultBankAccountId?: string | null;
  canReconcile: boolean;
};

function digits(value: string | null | undefined) {
  return (value ?? "").replace(/\D/g, "");
}

function formatSigned(amount: string) {
  const n = Number(amount);
  const abs = Math.abs(n).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return n < 0 ? `-${abs}` : abs;
}

export function PdfStatementImport({
  bankAccounts,
  offsetAccounts,
  reconciliationId,
  defaultBankAccountId,
  canReconcile,
}: Props) {
  const router = useRouter();
  const [extractState, extractAction, extractPending] = useActionState(
    extractPdfStatementAction,
    initialState,
  );
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);

  function extractPdf(file: File) {
    const formData = new FormData();
    formData.set("file", file);
    startTransition(() => {
      extractAction(formData);
    });
  }
  const [importState, importAction, importPending] = useActionState(
    importReviewedStatementAction,
    initialState,
  );
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [bankAccountId, setBankAccountId] = useState(defaultBankAccountId ?? "");
  const [bulkAccountId, setBulkAccountId] = useState("");
  const [postToAccounts, setPostToAccounts] = useState(canReconcile);
  const [hydratedExtractKey, setHydratedExtractKey] = useState<string | null>(
    null,
  );

  const extract = extractState.extract;
  const extractKey = extract
    ? `${extract.accountNumber ?? ""}:${extract.periodTo ?? ""}:${extract.rows.length}:${extract.closingBalance ?? ""}`
    : null;

  if (extract && extractKey && extractKey !== hydratedExtractKey) {
    setHydratedExtractKey(extractKey);
    setRows(
      extract.rows.map((row, index) => ({
        key: row.externalId ?? `${row.transactionDate}-${index}`,
        include: true,
        transactionDate: row.transactionDate,
        description: row.description,
        amount: row.amount,
        reference: row.reference,
        externalId: row.externalId,
        offsetAccountId: suggestOffsetAccountId(row, offsetAccounts) ?? "",
      })),
    );
    const matched = bankAccounts.find(
      (account) =>
        extract.accountNumber &&
        digits(account.accountNumber) === digits(extract.accountNumber),
    );
    if (matched) setBankAccountId(matched.id);
    else if (defaultBankAccountId) setBankAccountId(defaultBankAccountId);
  }

  useEffect(() => {
    if (importState.ok && importState.id) {
      router.push(`/banking?recon=${importState.id}&tab=workspace`);
    }
  }, [importState.ok, importState.id, router]);

  const selectedRows = useMemo(
    () => rows.filter((row) => row.include),
    [rows],
  );
  const missingAccounts = selectedRows.filter((row) => !row.offsetAccountId);
  const selectedBank = bankAccounts.find((account) => account.id === bankAccountId);
  const bookableAccounts = offsetAccounts.filter(
    (account) => account.id !== selectedBank?.glAccountId,
  );
  const accountMismatch =
    Boolean(extract?.accountNumber) &&
    Boolean(selectedBank?.accountNumber) &&
    digits(extract?.accountNumber) !== digits(selectedBank?.accountNumber);

  const rowsJson = JSON.stringify(
    selectedRows.map((row) => ({
      transactionDate: row.transactionDate,
      description: row.description,
      amount: row.amount,
      reference: row.reference,
      externalId: row.externalId,
      offsetAccountId: row.offsetAccountId || null,
    })),
  );

  if (bankAccounts.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Link a bank account to a cash GL first, then upload the statement PDF.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="space-y-2">
          <Label>Bank statement PDF</Label>
          <StatementFileDropzone
            accept={PDF_ACCEPT}
            maxSize={PDF_MAX_BYTES}
            disabled={extractPending}
            extensions={[".pdf"]}
            label="Drop a PDF here, or click to choose a file"
            hint="Text PDFs from the bank work best · up to 5 MB"
            fileName={pdfFile?.name}
            onReject={(message) => {
              setDropError(
                message === "That file is too large."
                  ? "PDF must be 5 MB or smaller."
                  : "Drop a PDF bank statement.",
              );
            }}
            onFile={(file) => {
              setPdfFile(file);
              setDropError(null);
              extractPdf(file);
            }}
          />
          <p className="text-xs text-muted-foreground">
            After extract, review each line and assign the account it belongs to.
          </p>
        </div>
        {dropError ? (
          <p className="text-sm text-destructive" role="alert">
            {dropError}
          </p>
        ) : null}
        {extractState.error ? (
          <p className="text-sm text-destructive" role="alert">
            {extractState.error}
          </p>
        ) : null}
        {extractState.ok && extractState.message ? (
          <p className="text-sm text-muted-foreground">{extractState.message}</p>
        ) : null}
        <Button
          type="button"
          disabled={extractPending || !pdfFile}
          onClick={() => {
            if (pdfFile) extractPdf(pdfFile);
          }}
        >
          {extractPending ? "Extracting…" : "Extract statement"}
        </Button>
      </div>

      {extract ? (
        <form action={importAction} className="space-y-4">
          <input type="hidden" name="rowsJson" value={rowsJson} />
          <input
            type="hidden"
            name="reconciliationId"
            value={reconciliationId ?? ""}
          />
          <input
            type="hidden"
            name="statementDate"
            value={extract.periodTo ?? extract.rows.at(-1)?.transactionDate ?? ""}
          />
          <input
            type="hidden"
            name="startingBalance"
            value={extract.openingBalance ?? ""}
          />
          <input
            type="hidden"
            name="endingBalance"
            value={extract.closingBalance ?? ""}
          />
          <input
            type="hidden"
            name="postToAccounts"
            value={postToAccounts && canReconcile ? "1" : "0"}
          />

          <div className="grid gap-3 rounded-lg border p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-muted-foreground">Bank</p>
              <p>{extract.bankName || "—"}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Account</p>
              <p>
                {extract.accountName || "—"}
                {extract.accountNumber ? ` · ${extract.accountNumber}` : ""}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Period</p>
              <p>
                {extract.periodFrom || "—"} → {extract.periodTo || "—"}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Opening / closing</p>
              <p className="font-mono tabular-nums">
                {extract.openingBalance || "—"} → {extract.closingBalance || "—"}
              </p>
            </div>
          </div>

          {extract.warnings.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">
              {extract.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="pdfBankAccountId">Bank account</Label>
            <select
              id="pdfBankAccountId"
              name="bankAccountId"
              required
              className={fieldClassName}
              value={bankAccountId}
              onChange={(e) => setBankAccountId(e.target.value)}
            >
              <option value="" disabled>
                Select…
              </option>
              {bankAccounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                  {account.accountNumber ? ` · ${account.accountNumber}` : ""}
                </option>
              ))}
            </select>
            {accountMismatch ? (
              <p className="text-sm text-destructive">
                Statement account number {extract.accountNumber} does not match
                the selected bank account.
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1 space-y-2">
              <Label htmlFor="bulkAccountId">Apply account to selected lines</Label>
              <select
                id="bulkAccountId"
                className={fieldClassName}
                value={bulkAccountId}
                onChange={(e) => setBulkAccountId(e.target.value)}
              >
                <option value="">Select…</option>
                {bookableAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.code} · {account.name}
                  </option>
                ))}
              </select>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={!bulkAccountId}
              onClick={() => {
                setRows((prev) =>
                  prev.map((row) =>
                    row.include ? { ...row, offsetAccountId: bulkAccountId } : row,
                  ),
                );
              }}
            >
              Apply
            </Button>
          </div>

          <div className="overflow-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="p-2 font-medium">Use</th>
                  <th className="p-2 font-medium">Date</th>
                  <th className="p-2 font-medium">Description</th>
                  <th className="p-2 text-right font-medium">Amount</th>
                  <th className="p-2 font-medium">Post to account</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key} className="border-b last:border-0 align-top">
                    <td className="p-2">
                      <input
                        type="checkbox"
                        checked={row.include}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((item) =>
                              item.key === row.key
                                ? { ...item, include: e.target.checked }
                                : item,
                            ),
                          )
                        }
                      />
                    </td>
                    <td className="p-2 whitespace-nowrap">{row.transactionDate}</td>
                    <td className="p-2">{row.description}</td>
                    <td className="p-2 text-right font-mono tabular-nums">
                      {formatSigned(row.amount)}
                    </td>
                    <td className="p-2 min-w-52">
                      <select
                        className={fieldClassName}
                        value={row.offsetAccountId}
                        disabled={!row.include}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((item) =>
                              item.key === row.key
                                ? { ...item, offsetAccountId: e.target.value }
                                : item,
                            ),
                          )
                        }
                      >
                        <option value="">Select account…</option>
                        {bookableAccounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.code} · {account.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {canReconcile ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={postToAccounts}
                onChange={(e) => setPostToAccounts(e.target.checked)}
              />
              Post selected lines into the bank account and the chosen accounts
            </label>
          ) : (
            <p className="text-sm text-muted-foreground">
              Lines will be imported for review. An accountant can post them to
              accounts from the reconciliation workspace.
            </p>
          )}

          {importState.error ? (
            <p className="text-sm text-destructive" role="alert">
              {importState.error}
            </p>
          ) : null}
          {importState.ok && importState.message ? (
            <p className="text-sm text-muted-foreground">{importState.message}</p>
          ) : null}

          <Button
            type="submit"
            disabled={
              importPending ||
              !bankAccountId ||
              selectedRows.length === 0 ||
              (postToAccounts && canReconcile && missingAccounts.length > 0)
            }
          >
            {importPending
              ? "Saving…"
              : postToAccounts && canReconcile
                ? "Import and post to accounts"
                : "Import statement lines"}
          </Button>
          {postToAccounts && canReconcile && missingAccounts.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              {missingAccounts.length} selected{" "}
              {missingAccounts.length === 1 ? "line still needs" : "lines still need"}{" "}
              an account.
            </p>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}
