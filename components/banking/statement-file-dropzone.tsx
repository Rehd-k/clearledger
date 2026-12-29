"use client";

import { useCallback } from "react";
import { FileUpIcon } from "lucide-react";
import { useDropzone, type Accept, type FileRejection } from "react-dropzone";
import { cn } from "cn";

type Props = {
  accept: Accept;
  maxSize?: number;
  disabled?: boolean;
  extensions?: string[];
  label: string;
  hint: string;
  fileName?: string | null;
  onFile: (file: File) => void;
  onReject?: (message: string) => void;
};

function rejectionMessage(rejections: FileRejection[], fallback: string) {
  const code = rejections[0]?.errors[0]?.code;
  if (code === "file-too-large") return "That file is too large.";
  if (code === "file-invalid-type") return fallback;
  if (code === "too-many-files") return "Drop one statement file.";
  return rejections[0]?.errors[0]?.message || fallback;
}

export function StatementFileDropzone({
  accept,
  maxSize,
  disabled,
  extensions,
  label,
  hint,
  fileName,
  onFile,
  onReject,
}: Props) {
  const onDrop = useCallback(
    (accepted: File[], rejected: FileRejection[]) => {
      if (rejected.length > 0) {
        onReject?.(rejectionMessage(rejected, "That file type is not supported."));
        return;
      }
      const file = accepted[0];
      if (!file) return;
      onFile(file);
    },
    [onFile, onReject],
  );

  const { getRootProps, getInputProps, isDragActive, isDragReject } = useDropzone({
    onDrop,
    accept,
    maxFiles: 1,
    maxSize,
    multiple: false,
    disabled,
    noKeyboard: false,
    validator: (file) => {
      if (!extensions?.length) return null;
      const name = file.name.toLowerCase();
      if (extensions.some((extension) => name.endsWith(extension))) return null;
      return {
        code: "file-invalid-type",
        message: "That file type is not supported.",
      };
    },
  });

  return (
    <div
      {...getRootProps({
        className: cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center transition-colors",
          isDragActive && !isDragReject
            ? "border-primary bg-primary/5"
            : "border-input bg-muted/30 hover:bg-muted/50",
          isDragReject && "border-destructive bg-destructive/5",
          disabled && "pointer-events-none opacity-60",
        ),
      })}
    >
      <input {...getInputProps()} />
      <FileUpIcon className="size-6 text-muted-foreground" aria-hidden />
      <span className="text-sm font-medium">
        {isDragActive ? "Drop the statement here" : label}
      </span>
      <span className="text-xs text-muted-foreground">{hint}</span>
      {fileName ? (
        <span className="max-w-full truncate text-xs font-medium">{fileName}</span>
      ) : null}
    </div>
  );
}
