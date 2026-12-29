"use server";

import { requireTenantContext } from "@/lib/auth/session";
import { searchWorkspace, type SearchHit } from "@/lib/services/searchService";

export async function searchWorkspaceAction(
  query: string,
): Promise<{ ok: true; hits: SearchHit[] } | { ok: false; error: string }> {
  try {
    const ctx = await requireTenantContext();
    const hits = await searchWorkspace(ctx, query);
    return { ok: true, hits };
  } catch {
    return { ok: false, error: "Search unavailable." };
  }
}
