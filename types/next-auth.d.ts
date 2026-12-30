import type { DefaultSession } from "next-auth";
// Load this module so TypeScript applies the JWT augmentation below.
import type {} from "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
    } & DefaultSession["user"];
    organizationId: string | null;
    membershipId: string | null;
    roleName: string | null;
    permissions: string[];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId?: string;
    organizationId?: string | null;
    membershipId?: string | null;
    roleName?: string | null;
    permissions?: string[];
  }
}
