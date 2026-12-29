"use client";

import { useEffect, useId, useRef, useState } from "react";
import { FileTextIcon, ImageIcon, XIcon } from "lucide-react";

import { fieldClassName } from "@/components/master-data/field-styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

type DraftAttachment = {
  id: string;
  file: File;
  kind: "RECEIPT" | "MEMO";
  previewUrl: string | null;
};

type Props = {
  maxFiles?: number;
};

function createDraft(file: File, kind: "RECEIPT" | "MEMO" = "RECEIPT"): DraftAttachment {
  const isImage = file.type.startsWith("image/");
  return {
    id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2)}`,
    file,
    kind,
    previewUrl: isImage ? URL.createObjectURL(file) : null,
  };
}

export function ExpenseAttachmentField({ maxFiles = 5 }: Props) {
  const inputId = useId();
  const [drafts, setDrafts] = useState<DraftAttachment[]>([]);
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;

  useEffect(() => {
    return () => {
      for (const draft of draftsRef.current) {
        if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
      }
    };
  }, []);

  function addFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    const incoming = Array.from(fileList).map((file) => createDraft(file));
    setDrafts((prev) => {
      const merged = [...prev, ...incoming];
      if (merged.length <= maxFiles) return merged;
      const kept = merged.slice(0, maxFiles);
      for (const draft of merged.slice(maxFiles)) {
        if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
      }
      return kept;
    });
  }

  function removeDraft(id: string) {
    setDrafts((prev) => {
      const target = prev.find((draft) => draft.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((draft) => draft.id !== id);
    });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor={inputId}>Receipts &amp; expense memos</Label>
        <p className="text-xs text-muted-foreground">
          Upload photos or scans of receipts and expense memos (JPG, PNG, WebP,
          GIF, or PDF · up to {maxFiles} files · 5 MB each).
        </p>
      </div>

      <label
        htmlFor={inputId}
        className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-muted/30 px-4 py-8 text-center transition-colors hover:bg-muted/50"
        onDragOver={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          addFiles(event.dataTransfer.files);
        }}
      >
        <ImageIcon className="size-6 text-muted-foreground" aria-hidden />
        <span className="text-sm font-medium">Choose files or drop images here</span>
        <span className="text-xs text-muted-foreground">
          Mark each file as a receipt or memo after selecting.
        </span>
        <input
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
          multiple
          className="sr-only"
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = "";
          }}
        />
      </label>

      {/* Named file inputs carry the selected drafts into FormData */}
      {drafts.map((draft) => (
        <input
          key={`file-${draft.id}`}
          type="file"
          name="attachments"
          className="hidden"
          ref={(input) => {
            if (!input) return;
            const transfer = new DataTransfer();
            transfer.items.add(draft.file);
            input.files = transfer.files;
          }}
        />
      ))}
      {drafts.map((draft) => (
        <input
          key={`kind-${draft.id}`}
          type="hidden"
          name="attachmentKinds"
          value={draft.kind}
        />
      ))}

      {drafts.length ? (
        <ul className="space-y-2">
          {drafts.map((draft) => (
            <li
              key={draft.id}
              className="flex items-center gap-3 rounded-lg border p-2"
            >
              {draft.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={draft.previewUrl}
                  alt=""
                  className="size-14 rounded object-cover"
                />
              ) : (
                <div className="flex size-14 items-center justify-center rounded bg-muted">
                  <FileTextIcon className="size-5 text-muted-foreground" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-sm font-medium">{draft.file.name}</p>
                <select
                  className={fieldClassName}
                  value={draft.kind}
                  onChange={(event) =>
                    setDrafts((prev) =>
                      prev.map((row) =>
                        row.id === draft.id
                          ? {
                              ...row,
                              kind: event.target.value as "RECEIPT" | "MEMO",
                            }
                          : row,
                      ),
                    )
                  }
                  aria-label={`Attachment type for ${draft.file.name}`}
                >
                  <option value="RECEIPT">Receipt</option>
                  <option value="MEMO">Expense memo</option>
                </select>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => removeDraft(draft.id)}
                aria-label={`Remove ${draft.file.name}`}
              >
                <XIcon className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
