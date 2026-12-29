import { z } from "zod";

export const healthCheckResultSchema = z.object({
  ok: z.boolean(),
  database: z.enum(["connected", "error"]),
  latencyMs: z.number().nonnegative(),
  checkedAt: z.string().datetime(),
  message: z.string(),
});

export type HealthCheckResult = z.infer<typeof healthCheckResultSchema>;
