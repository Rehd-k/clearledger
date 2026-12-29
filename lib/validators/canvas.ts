import { z } from "zod";

export const canvasPresetSchema = z.enum(["COA_TREE", "CASH_FLOW"]);

export const saveNodePositionsSchema = z.object({
  viewId: z.string().min(1),
  nodes: z
    .array(
      z.object({
        accountId: z.string().min(1),
        positionX: z.number().finite(),
        positionY: z.number().finite(),
        expanded: z.boolean().optional(),
      }),
    )
    .max(2000),
});

export const saveViewportSchema = z.object({
  viewId: z.string().min(1),
  viewportX: z.number().finite(),
  viewportY: z.number().finite(),
  viewportZoom: z.number().positive().max(8),
});

export const upsertCustomEdgeSchema = z.object({
  viewId: z.string().min(1),
  sourceAccountId: z.string().min(1),
  targetAccountId: z.string().min(1),
  label: z.string().trim().max(120).optional().nullable(),
  weight: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,4})?$/)
    .optional()
    .nullable(),
});

export const deleteCustomEdgeSchema = z.object({
  viewId: z.string().min(1),
  edgeId: z.string().min(1),
});

export const ensureCanvasViewSchema = z.object({
  preset: canvasPresetSchema,
  name: z.string().trim().min(1).max(120).optional(),
});

export const setNodeExpandedSchema = z.object({
  viewId: z.string().min(1),
  accountId: z.string().min(1),
  expanded: z.boolean(),
});
