import { z } from "zod";

import { SYSTEM_ROLE_NAMES } from "@/lib/permissions/roles";

export const inviteMemberSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().trim().toLowerCase(),
  roleName: z.enum(SYSTEM_ROLE_NAMES),
  temporaryPassword: z.string().min(8).max(128),
});

export const changeRoleSchema = z.object({
  membershipId: z.string().min(1),
  roleName: z.enum(SYSTEM_ROLE_NAMES),
});

export const setStatusSchema = z.object({
  membershipId: z.string().min(1),
  status: z.enum(["ACTIVE", "SUSPENDED"]),
});
