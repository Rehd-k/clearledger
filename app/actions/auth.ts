"use server";

import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { signIn, signOut } from "@/lib/auth";
import { rateLimitAuth } from "@/lib/security/rate-limit";
import { registerWithOrganization } from "@/lib/services/organizationService";
import { loginSchema, registerSchema } from "@/lib/validators/auth";

export type AuthActionState = {
  ok: boolean;
  error?: string;
};

async function authRateKey(email: string): Promise<string> {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip") ||
    "local";
  return `${ip}:${email}`;
}

export async function registerAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = registerSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    organizationName: formData.get("organizationName"),
    baseCurrency: formData.get("baseCurrency") || "NGN",
  });

  if (!parsed.success) {
    return { ok: false, error: "Please check your details and try again." };
  }

  const limited = rateLimitAuth(await authRateKey(parsed.data.email));
  if (!limited.ok) {
    return {
      ok: false,
      error: `Too many attempts. Try again in ${limited.retryAfterSec}s.`,
    };
  }

  try {
    await registerWithOrganization(parsed.data);
  } catch (error) {
    if (error instanceof Error && error.message === "EMAIL_IN_USE") {
      return { ok: false, error: "An account with that email already exists." };
    }
    console.error("[registerAction]", error);
    const detail =
      process.env.NODE_ENV === "development" && error instanceof Error
        ? error.message
        : "Registration failed. Please try again.";
    return { ok: false, error: detail };
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirect: false,
    });
  } catch {
    return {
      ok: false,
      error: "Account created, but sign-in failed. Please log in.",
    };
  }

  redirect("/dashboard");
}

export async function loginAction(
  _prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { ok: false, error: "Invalid email or password." };
  }

  const limited = rateLimitAuth(await authRateKey(parsed.data.email));
  if (!limited.ok) {
    return {
      ok: false,
      error: `Too many attempts. Try again in ${limited.retryAfterSec}s.`,
    };
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirect: false,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return { ok: false, error: "Invalid email or password." };
    }
    throw error;
  }

  redirect("/dashboard");
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}
