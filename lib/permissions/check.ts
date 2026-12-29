import type { PermissionKey } from "@/lib/permissions/keys";

export function hasPermission(
  permissions: string[] | undefined | null,
  required: PermissionKey | PermissionKey[],
): boolean {
  const held = permissions ?? [];
  if (held.includes("*")) {
    return true;
  }

  const needed = Array.isArray(required) ? required : [required];
  return needed.every((key) => held.includes(key));
}

export function hasAnyPermission(
  permissions: string[] | undefined | null,
  required: PermissionKey[],
): boolean {
  const held = permissions ?? [];
  if (held.includes("*")) {
    return true;
  }
  return required.some((key) => held.includes(key));
}
