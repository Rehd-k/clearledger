import type { DefaultSession } from "next-auth";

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
