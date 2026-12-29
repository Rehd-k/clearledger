export const CANVAS_NODE_SIZE = {
  width: 280,
  height: 88,
  colGap: 340,
  rowGap: 24,
};

/** ELK rightward layout for nodes missing saved coordinates. */
export async function computeElkLayout(
  nodes: Array<{ id: string; width?: number; height?: number }>,
  edges: Array<{ source: string; target: string }>,
): Promise<Map<string, { x: number; y: number }>> {
  const ELK = (await import("elkjs/lib/elk.bundled.js")).default;
  const elk = new ELK();

  const graph = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.spacing.nodeNode": String(CANVAS_NODE_SIZE.rowGap),
      "elk.layered.spacing.nodeNodeBetweenLayers": String(
        CANVAS_NODE_SIZE.colGap - CANVAS_NODE_SIZE.width,
      ),
    },
    children: nodes.map((n) => ({
      id: n.id,
      width: n.width ?? CANVAS_NODE_SIZE.width,
      height: n.height ?? CANVAS_NODE_SIZE.height,
    })),
    edges: edges.map((e, i) => ({
      id: `e-${i}`,
      sources: [e.source],
      targets: [e.target],
    })),
  };

  const result = await elk.layout(graph);
  const map = new Map<string, { x: number; y: number }>();
  for (const child of result.children ?? []) {
    map.set(child.id, { x: child.x ?? 0, y: child.y ?? 0 });
  }
  return map;
}
