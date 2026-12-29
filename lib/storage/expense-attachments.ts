import "server-only";

import { mkdir, writeFile, readFile, unlink } from "node:fs/promises";
import path from "node:path";

import { randomUUID } from "node:crypto";

export const EXPENSE_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const EXPENSE_ATTACHMENT_MAX_FILES = 5;

export const EXPENSE_ATTACHMENT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
] as const;

export type AllowedExpenseMimeType =
  (typeof EXPENSE_ATTACHMENT_MIME_TYPES)[number];

const EXT_BY_MIME: Record<AllowedExpenseMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
};

function storageRoot() {
  return path.join(process.cwd(), "storage", "expense-attachments");
}

export function isAllowedExpenseMimeType(
  mimeType: string,
): mimeType is AllowedExpenseMimeType {
  return (EXPENSE_ATTACHMENT_MIME_TYPES as readonly string[]).includes(
    mimeType,
  );
}

export function absoluteExpenseAttachmentPath(storageKey: string) {
  const root = storageRoot();
  const absolute = path.resolve(root, storageKey);
  if (!absolute.startsWith(root + path.sep) && absolute !== root) {
    throw new Error("INVALID_STORAGE_KEY");
  }
  return absolute;
}

export async function writeExpenseAttachmentFile(input: {
  organizationId: string;
  mimeType: AllowedExpenseMimeType;
  bytes: Buffer;
}) {
  const id = randomUUID();
  const ext = EXT_BY_MIME[input.mimeType];
  const storageKey = path.posix.join(input.organizationId, `${id}.${ext}`);
  const absolute = absoluteExpenseAttachmentPath(storageKey);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, input.bytes);
  return storageKey;
}

export async function readExpenseAttachmentFile(storageKey: string) {
  return readFile(absoluteExpenseAttachmentPath(storageKey));
}

export async function deleteExpenseAttachmentFile(storageKey: string) {
  try {
    await unlink(absoluteExpenseAttachmentPath(storageKey));
  } catch {
    // Missing files are fine during cleanup.
  }
}
