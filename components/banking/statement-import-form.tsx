"use client";

import { useActionState, useMemo, useState } from "react";

import {
  importStatementAction,
  previewCsvAction,
  type BankingActionState,
} from "@/app/actions/banking";
import { StatementFileDropzone } from "@/components/banking/statement-file-dropzone";
import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { BankAccountDto } from "@/lib/services/bankAccountService";

const initialState: BankingActionState = { ok: false };

type Props = {
  bankAccounts: BankAccountDto[];
  reconciliationId?: string | null;
  defaultBankAccountId?: string | null;
};

export function StatementImportForm({
  bankAccounts,
  reconciliationId,
  defaultBankAccountId,
}: Props) {
  const [format, setFormat] = useState<"CSV" | "OFX">("CSV");
  const [fileText, setFileText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);
  const [dateCol, setDateCol] = useState("");
  const [descCol, setDescCol] = useState("");
  const [amountCol, setAmountCol] = useState("");
  const [debitCol, setDebitCol] = useState("");
  const [creditCol, setCreditCol] = useState("");
  const [refCol, setRefCol] = useState("");
  const [mode, setMode] = useState<"amount" | "split">("amount");

  const [previewState, previewAction, previewPending] = useActionState(
    previewCsvAction,
    initialState,
  );
  const [importState, importAction, importPending] = useActionState(
    importStatementAction,
    initialState,
  );

  const headers = previewState.headers ?? [];

  const mappingJson = useMemo(() => {
    if (format !== "CSV") return "";
    return JSON.stringify({
      date: dateCol,
      description: descCol,
      amount: mode === "amount" ? amountCol || null : null,
      debit: mode === "split" ? debitCol || null : null,
      credit: mode === "split" ? creditCol || null : null,
      reference: refCol || null,
    });
  }, [format, dateCol, descCol, amountCol, debitCol, creditCol, refCol, mode]);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="format">File format</Label>
        <select
          id="format"
          className={fieldClassName}
          value={format}
          onChange={(e) => setFormat(e.target.value as "CSV" | "OFX")}
        >
          <option value="CSV">CSV</option>
          <option value="OFX">OFX / QFX</option>
        </select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="fileText">Statement file contents</Label>
        <textarea
          id="fileText"
          className={`${fieldClassName} min-h-36 font-mono text-xs`}
          value={fileText}
          onChange={(e) => setFileText(e.target.value)}
          placeholder={
            format === "CSV"
              ? "Paste CSV (header row required)…"
              : "Paste OFX / QFX text…"
          }
        />
        <StatementFileDropzone
          accept={
            format === "CSV"
              ? {
                  "text/csv": [".csv"],
                  "text/plain": [".csv"],
                  "application/vnd.ms-excel": [".csv"],
                }
              : {
                  "text/plain": [".ofx", ".qfx"],
                  "application/x-ofx": [".ofx", ".qfx"],
                  "application/octet-stream": [".ofx", ".qfx"],
                }
          }
          extensions={format === "CSV" ? [".csv"] : [".ofx", ".qfx"]}
          label={
            format === "CSV"
              ? "Drop a CSV here, or click to choose a file"
              : "Drop an OFX / QFX file here, or click to choose a file"
          }
          hint="Or paste the statement text above"
          fileName={fileName}
          onReject={() => {
            setDropError(
              format === "CSV"
                ? "Drop a CSV statement file."
                : "Drop an OFX or QFX statement file.",
            );
          }}
          onFile={async (file) => {
            setFileName(file.name);
            setDropError(null);
            setFileText(await file.text());
          }}
        />
        {dropError ? (
          <p className="text-sm text-destructive" role="alert">
            {dropError}
          </p>
        ) : null}
      </div>

      {format === "CSV" ? (
        <form action={previewAction} className="space-y-3">
          <input type="hidden" name="fileText" value={fileText} />
          <Button type="submit" variant="outline" disabled={previewPending || !fileText}>
            {previewPending ? "Reading…" : "Detect CSV columns"}
          </Button>
          {headers.length > 0 ? (
            <div className="space-y-4 rounded-lg border p-4">
              <p className="text-sm text-muted-foreground">
                Map columns · preview {previewState.previewRows?.length ?? 0}{" "}
                row(s)
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Date</Label>
                  <select
                    className={fieldClassName}
                    value={dateCol}
                    onChange={(e) => setDateCol(e.target.value)}
                  >
                    <option value="">Select…</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label>Description</Label>
                  <select
                    className={fieldClassName}
                    value={descCol}
                    onChange={(e) => setDescCol(e.target.value)}
                  >
                    <option value="">Select…</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>Amount mode</Label>
                  <select
                    className={fieldClassName}
                    value={mode}
                    onChange={(e) =>
                      setMode(e.target.value as "amount" | "split")
                    }
                  >
                    <option value="amount">Single signed Amount column</option>
                    <option value="split">Separate Debit + Credit</option>
                  </select>
                </div>
                {mode === "amount" ? (
                  <div className="space-y-2">
                    <Label>Amount</Label>
                    <select
                      className={fieldClassName}
                      value={amountCol}
                      onChange={(e) => setAmountCol(e.target.value)}
                    >
                      <option value="">Select…</option>
                      {headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2">
                      <Label>Debit (out)</Label>
                      <select
                        className={fieldClassName}
                        value={debitCol}
                        onChange={(e) => setDebitCol(e.target.value)}
                      >
                        <option value="">Select…</option>
                        {headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <Label>Credit (in)</Label>
                      <select
                        className={fieldClassName}
                        value={creditCol}
                        onChange={(e) => setCreditCol(e.target.value)}
                      >
                        <option value="">Select…</option>
                        {headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
                <div className="space-y-2">
                  <Label>Reference (optional)</Label>
                  <select
                    className={fieldClassName}
                    value={refCol}
                    onChange={(e) => setRefCol(e.target.value)}
                  >
                    <option value="">None</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          ) : null}
        </form>
      ) : null}

      <form action={importAction} className="space-y-4">
        <input type="hidden" name="format" value={format} />
        <input type="hidden" name="fileText" value={fileText} />
        <input type="hidden" name="mappingJson" value={mappingJson} />
        {reconciliationId ? (
          <input type="hidden" name="reconciliationId" value={reconciliationId} />
        ) : null}
        <div className="space-y-2">
          <Label htmlFor="bankAccountId">Bank account</Label>
          <select
            id="bankAccountId"
            name="bankAccountId"
            required
            className={fieldClassName}
            defaultValue={defaultBankAccountId ?? ""}
          >
            <option value="" disabled>
              Select…
            </option>
            {bankAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        {importState.error ? (
          <p className="text-sm text-destructive" role="alert">
            {importState.error}
          </p>
        ) : null}
        {importState.ok && importState.message ? (
          <p className="text-sm text-muted-foreground">{importState.message}</p>
        ) : null}
        <Button type="submit" disabled={importPending || !fileText}>
          {importPending ? "Importing…" : "Import statement"}
        </Button>
      </form>
    </div>
  );
}
