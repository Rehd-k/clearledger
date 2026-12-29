/** Shared TanStack Query keys — Canvas and Table must use the same account keys. */
export const queryKeys = {
  accounts: (organizationId: string) =>
    ["accounts", organizationId] as const,
  canvasView: (organizationId: string, preset: string) =>
    ["canvasView", organizationId, preset] as const,
};
