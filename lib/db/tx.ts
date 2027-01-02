/** Interactive transactions can exceed Prisma's 5s default on cold start. */
export const INTERACTIVE_TX = { maxWait: 10_000, timeout: 30_000 } as const;
