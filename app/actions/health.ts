"use server";

import { io } from "next/cache";

import { prisma } from "@/lib/db/prisma";
import {
  healthCheckResultSchema,
  type HealthCheckResult,
} from "@/lib/validators/health";

export async function checkDatabaseHealth(): Promise<HealthCheckResult> {
  await io();
  const startedAt = Date.now();

  try {
    await prisma.$queryRaw`SELECT 1`;

    return healthCheckResultSchema.parse({
      ok: true,
      database: "connected",
      latencyMs: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
      message: "PostgreSQL connection verified via Prisma.",
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown database error";

    return healthCheckResultSchema.parse({
      ok: false,
      database: "error",
      latencyMs: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
      message: detail,
    });
  }
}
