import Link from "next/link";
import { io } from "next/cache";

import { buttonVariants } from "@/components/ui/button";
import { auth } from "@/lib/auth";
import { cn } from "@/lib/utils";

type LandingAuthLinksProps = {
  placement: "header" | "hero" | "cta";
};

const guestFallback = {
  header: (
    <div className="flex items-center gap-2">
      <span className="hidden h-8 w-16 sm:block" />
      <span className="h-8 w-28 rounded-lg bg-muted" />
    </div>
  ),
  hero: (
    <div className="flex flex-wrap gap-3">
      <span className="h-9 w-40 rounded-lg bg-muted" />
      <span className="h-9 w-24 rounded-lg bg-muted" />
    </div>
  ),
  cta: (
    <div className="flex flex-wrap justify-center gap-3">
      <span className="h-9 w-40 rounded-lg bg-primary-foreground/20" />
      <span className="h-9 w-24 rounded-lg bg-primary-foreground/10" />
    </div>
  ),
} as const;

export function LandingAuthFallback({
  placement,
}: LandingAuthLinksProps) {
  return guestFallback[placement];
}

export async function LandingAuthLinks({ placement }: LandingAuthLinksProps) {
  await io();
  const session = await auth();
  const signedIn = Boolean(session?.user);

  if (placement === "header") {
    return signedIn ? (
      <Link
        href="/dashboard"
        className={cn(buttonVariants({ size: "lg" }), "px-3")}
      >
        Open workspace
      </Link>
    ) : (
      <div className="flex items-center gap-1.5 sm:gap-2">
        <Link
          href="/login"
          className={cn(
            buttonVariants({ variant: "ghost", size: "lg" }),
            "hidden px-3 sm:inline-flex",
          )}
        >
          Sign in
        </Link>
        <Link
          href="/register"
          className={cn(buttonVariants({ size: "lg" }), "px-3")}
        >
          Create organization
        </Link>
      </div>
    );
  }

  if (placement === "cta") {
    return signedIn ? (
      <Link
        href="/dashboard"
        className={cn(
          buttonVariants({ size: "lg" }),
          "bg-primary-foreground px-4 text-primary hover:bg-primary-foreground/90",
        )}
      >
        Open workspace
      </Link>
    ) : (
      <div className="flex flex-wrap justify-center gap-3">
        <Link
          href="/register"
          className={cn(
            buttonVariants({ size: "lg" }),
            "bg-primary-foreground px-4 text-primary hover:bg-primary-foreground/90",
          )}
        >
          Create organization
        </Link>
        <Link
          href="/login"
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "border-primary-foreground/30 bg-transparent px-4 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground",
          )}
        >
          Sign in
        </Link>
      </div>
    );
  }

  return signedIn ? (
    <Link
      href="/dashboard"
      className={cn(buttonVariants({ size: "lg" }), "px-4")}
    >
      Open workspace
    </Link>
  ) : (
    <div className="flex flex-wrap gap-3">
      <Link
        href="/register"
        className={cn(buttonVariants({ size: "lg" }), "px-4")}
      >
        Create organization
      </Link>
      <Link
        href="/login"
        className={cn(
          buttonVariants({ variant: "outline", size: "lg" }),
          "px-4",
        )}
      >
        Sign in
      </Link>
    </div>
  );
}
