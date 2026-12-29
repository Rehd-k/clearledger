import Link from "next/link";
import { io } from "next/cache";

import { auth } from "@/lib/auth";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export async function HomeAuthLinks() {
  await io();
  const session = await auth();

  if (session?.user) {
    return (
      <Link href="/dashboard" className={cn(buttonVariants())}>
        Open dashboard
      </Link>
    );
  }

  return (
    <>
      <Link href="/register" className={cn(buttonVariants())}>
        Create organization
      </Link>
      <Link href="/login" className={cn(buttonVariants({ variant: "outline" }))}>
        Sign in
      </Link>
    </>
  );
}
