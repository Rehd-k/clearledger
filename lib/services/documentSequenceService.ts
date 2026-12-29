import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";

export type DocumentSequenceKind =
  | "JOURNAL"
  | "INVOICE"
  | "CREDIT_NOTE"
  | "BILL"
  | "RECEIPT"
  | "PAYMENT"
  | "PAYRUN"
  | "PAYSLIP";

const PREFIX: Record<DocumentSequenceKind, string> = {
  JOURNAL: "JE",
  INVOICE: "INV",
  CREDIT_NOTE: "CN",
  BILL: "BILL",
  RECEIPT: "RCP",
  PAYMENT: "PAY",
  PAYRUN: "PR",
  PAYSLIP: "PS",
};

/**
 * Allocate the next sequential document number for (org, type, calendar year).
 * Uses INSERT … ON CONFLICT DO NOTHING + SELECT … FOR UPDATE.
 */
export async function allocateDocumentNumber(
  organizationId: string,
  documentDate: Date,
  documentType: DocumentSequenceKind,
  tx: Prisma.TransactionClient,
): Promise<string> {
  const year = documentDate.getUTCFullYear();
  const prefix = PREFIX[documentType];
  const seqId = `seq_${organizationId}_${documentType}_${year}`;

  await tx.$executeRaw`
    INSERT INTO "DocumentSequence" (
      id, "organizationId", "documentType", prefix, year, "nextNumber", "createdAt", "updatedAt"
    )
    VALUES (
      ${seqId},
      ${organizationId},
      ${documentType},
      ${prefix},
      ${year},
      1,
      NOW(),
      NOW()
    )
    ON CONFLICT ("organizationId", "documentType", year) DO NOTHING
  `;

  const rows = await tx.$queryRaw<
    { id: string; prefix: string; year: number; nextNumber: number }[]
  >`
    SELECT id, prefix, year, "nextNumber"
    FROM "DocumentSequence"
    WHERE "organizationId" = ${organizationId}
      AND "documentType" = ${documentType}
      AND year = ${year}
    FOR UPDATE
  `;

  const seq = rows[0];
  if (!seq) {
    throw new Error("SEQUENCE_MISSING");
  }

  const number = seq.nextNumber;
  await tx.documentSequence.update({
    where: { id: seq.id },
    data: { nextNumber: number + 1 },
  });

  return `${seq.prefix}-${seq.year}-${String(number).padStart(4, "0")}`;
}
