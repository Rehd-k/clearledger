export type CanvasPreset = "COA_TREE" | "CASH_FLOW";
export type CanvasEdgeKind = "HIERARCHY" | "CASH_FLOW" | "CUSTOM_ALLOCATION";

export type CanvasNodeDto = {
  accountId: string;
  positionX: number;
  positionY: number;
  expanded: boolean;
};

export type CanvasEdgeDto = {
  id: string;
  sourceAccountId: string;
  targetAccountId: string;
  kind: CanvasEdgeKind;
  label: string | null;
  weight: string | null;
};

export type CanvasViewDto = {
  id: string;
  name: string;
  preset: CanvasPreset;
  viewportX: number;
  viewportY: number;
  viewportZoom: number;
  nodes: CanvasNodeDto[];
  edges: CanvasEdgeDto[];
};
