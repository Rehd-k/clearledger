import { io } from "next/cache";

import { PricingPlans } from "@/components/landing/pricing-plans";
import { auth } from "@/lib/auth";

export async function PricingPlansGate() {
  await io();
  const session = await auth();
  return <PricingPlans signedIn={Boolean(session?.user)} />;
}

export function PricingPlansFallback() {
  return <PricingPlans signedIn={false} />;
}
