import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { verifyPassword } from "@/lib/auth/password";
import { prisma } from "@/lib/db/prisma";
import { getActiveMembershipForUser } from "@/lib/services/organizationService";
import { loginSchema } from "@/lib/validators/auth";

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (raw) => {
        const parsed = loginSchema.safeParse(raw);
        if (!parsed.success) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email: parsed.data.email },
        });

        if (!user) {
          return null;
        }

        const valid = await verifyPassword(parsed.data.password, user.passwordHash);
        if (!valid) {
          return null;
        }

        const membership = await getActiveMembershipForUser(user.id);

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          organizationId: membership?.organizationId ?? null,
          membershipId: membership?.id ?? null,
          roleName: membership?.role.name ?? null,
          permissions: membership?.role.permissions ?? [],
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as {
          id: string;
          organizationId?: string | null;
          membershipId?: string | null;
          roleName?: string | null;
          permissions?: string[];
        };
        token.userId = u.id;
      }

      // Always refresh tenant/role/permissions so Team & Roles changes apply without re-login.
      if (token.userId) {
        const membership = await getActiveMembershipForUser(token.userId);
        token.organizationId = membership?.organizationId ?? null;
        token.membershipId = membership?.id ?? null;
        token.roleName = membership?.role.name ?? null;
        token.permissions = membership?.role.permissions ?? [];
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.userId ?? token.sub ?? "";
      }
      session.organizationId = token.organizationId ?? null;
      session.membershipId = token.membershipId ?? null;
      session.roleName = token.roleName ?? null;
      session.permissions = token.permissions ?? [];
      return session;
    },
  },
});
