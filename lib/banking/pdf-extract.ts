import "server-only";

import { extractText, getDocumentProxy } from "unpdf";

export const STATEMENT_PDF_MAX_BYTES = 5 * 1024 * 1024;

export async function extractStatementPdfText(
  bytes: Uint8Array,
): Promise<string> {
  const pdf = await getDocumentProxy(bytes);
  try {
    const extracted = await extractText(pdf, { mergePages: true });
    return Array.isArray(extracted.text)
      ? extracted.text.join("\n")
      : extracted.text;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
