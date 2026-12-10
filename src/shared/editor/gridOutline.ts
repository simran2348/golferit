import type { Vec2 } from '../types/course';

export type Cell = { col: number; row: number };
export type InSet = (col: number, row: number) => boolean;

/**
 * Trace the boundary of a cell set into closed loops of grid-corner points.
 * Edges run clockwise (screen space) around filled cells, so each corner has
 * at most one outgoing edge once corner-only contacts are excluded.
 */
export const traceLoops = (cells: readonly Cell[], inSet: InSet): Vec2[][] => {
  const edges = new Map<string, Vec2>();
  const key = (x: number, z: number) => `${x},${z}`;
  for (const { col: c, row: r } of cells) {
    if (!inSet(c, r - 1)) edges.set(key(c, r), { x: c + 1, z: r });
    if (!inSet(c + 1, r)) edges.set(key(c + 1, r), { x: c + 1, z: r + 1 });
    if (!inSet(c, r + 1)) edges.set(key(c + 1, r + 1), { x: c, z: r + 1 });
    if (!inSet(c - 1, r)) edges.set(key(c, r + 1), { x: c, z: r });
  }
  const loops: Vec2[][] = [];
  while (edges.size > 0) {
    const [startKey] = edges.keys();
    if (startKey === undefined) break;
    const [sx, sz] = startKey.split(',').map(Number);
    const loop: Vec2[] = [];
    let cursor: Vec2 = { x: sx ?? 0, z: sz ?? 0 };
    // Each cell adds at most four edges.
    for (let guard = 0; guard <= 4 * cells.length; guard++) {
      const k = key(cursor.x, cursor.z);
      const next = edges.get(k);
      if (!next) break;
      edges.delete(k);
      loop.push(cursor);
      cursor = next;
    }
    loops.push(simplify(loop));
  }
  return loops;
};

/** Drop points that sit in the middle of a straight run. */
const simplify = (loop: Vec2[]): Vec2[] =>
  loop.filter((p, i) => {
    const prev = loop[(i - 1 + loop.length) % loop.length]!;
    const next = loop[(i + 1) % loop.length]!;
    return !(
      (prev.x === p.x && p.x === next.x) ||
      (prev.z === p.z && p.z === next.z)
    );
  });
