import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import type { ExpenseAttachmentKind } from "@/lib/generated/prisma/enums";
import {
  deleteExpenseAttachmentFile,
  EXPENSE_ATTACHMENT_MAX_BYTES,
  EXPENSE_ATTACHMENT_MAX_FILES,
  isAllowedExpenseMimeType,
  writeExpenseAttachmentFile,
  type AllowedExpenseMimeType,
} from "@/lib/storage/expense-attachments";
import { auditService } from "@/lib/services/auditService";

export type ExpenseAttachmentDto = {
  id: string;
  vendorBillId: string;
  kind: ExpenseAttachmentKind;
  fileName: string;
  mimeType: string;
  byteSize: number;
  createdAt: string;
};

export type ExpenseAttachmentUpload = {
  kind: ExpenseAttachmentKind;
  fileName: string;
  mimeType: AllowedExpenseMimeType;
  bytes: Buffer;
};

function mapAttachment(row: {
  id: string;
  vendorBillId: string;
  kind: ExpenseAttachmentKind;
  fileName: string;
  mimeType: string;
  byteSize: number;
  createdAt: Date;
}): ExpenseAttachmentDto {
  return {
    id: row.id,
    vendorBillId: row.vendorBillId,
    kind: row.kind,
    fileName: row.fileName,
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    createdAt: row.createdAt.toISOString(),
  };
}

export function validateExpenseAttachmentUploads(
  uploads: ExpenseAttachmentUpload[],
) {
  if (uploads.length > EXPENSE_ATTACHMENT_MAX_FILES) {
    throw new Error("TOO_MANY_ATTACHMENTS");
  }
  for (const upload of uploads) {
    if (!isAllowedExpenseMimeType(upload.mimeType)) {
      throw new Error("INVALID_ATTACHMENT_TYPE");
    }
    if (upload.bytes.byteLength <= 0) {
      throw new Error("EMPTY_ATTACHMENT");
    }
    if (upload.bytes.byteLength > EXPENSE_ATTACHMENT_MAX_BYTES) {
      throw new Error("ATTACHMENT_TOO_LARGE");
    }
    if (!upload.fileName.trim()) {
      throw new Error("INVALID_ATTACHMENT_NAME");
    }
  }
}

export async function listExpenseAttachmentsForBills(
  organizationId: string,
  vendorBillIds: string[],
): Promise<ExpenseAttachmentDto[]> {
  if (!vendorBillIds.length) return [];
  const rows = await prisma.expenseAttachment.findMany({
    where: {
      organizationId,
      vendorBillId: { in: vendorBillIds },
    },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(mapAttachment);
}

export async function getExpenseAttachment(
  organizationId: string,
  attachmentId: string,
) {
  return prisma.expenseAttachment.findFirst({
    where: { id: attachmentId, organizationId },
  });
}

export async function saveVendorBillAttachments(
  ctx: ServiceContext,
  vendorBillId: string,
  uploads: ExpenseAttachmentUpload[],
): Promise<ExpenseAttachmentDto[]> {
  if (!uploads.length) return [];
  validateExpenseAttachmentUploads(uploads);

  const bill = await prisma.vendorBill.findFirst({
    where: { id: vendorBillId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!bill) {
    throw new Error("BILL_NOT_FOUND");
  }

  const writtenKeys: string[] = [];
  try {
    const created: ExpenseAttachmentDto[] = [];
    for (const upload of uploads) {
      const storageKey = await writeExpenseAttachmentFile({
        organizationId: ctx.organizationId,
        mimeType: upload.mimeType,
        bytes: upload.bytes,
      });
      writtenKeys.push(storageKey);

      const row = await prisma.expenseAttachment.create({
        data: {
          organizationId: ctx.organizationId,
          vendorBillId,
          kind: upload.kind,
          fileName: upload.fileName.trim().slice(0, 200),
          mimeType: upload.mimeType,
          byteSize: upload.bytes.byteLength,
          storageKey,
        },
      });
      created.push(mapAttachment(row));
    }

    await auditService.log({
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: "vendorBill.attachments",
      entityType: "VendorBill",
      entityId: vendorBillId,
      afterState: {
        count: created.length,
        attachmentIds: created.map((item) => item.id),
      },
    });

    return created;
  } catch (error) {
    await Promise.all(writtenKeys.map((key) => deleteExpenseAttachmentFile(key)));
    throw error;
  }
}
