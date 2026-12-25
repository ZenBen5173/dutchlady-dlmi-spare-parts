import type { Wall } from "./room";

export type Spot2 = [number, number];
const CELL = 0.12;
/** how close a person's middle can come to a rack or a table */
const GIRTH = 0.26;

/** Finds the way round racks and tables. */
export function makeWalker(walls: Wall[], area: Wall) {
  const w = Math.ceil((area.x1 - area.x0) / CELL);
  const d = Math.ceil((area.z1 - area.z0) / CELL);
  const free = (x: number, z: number) =>
    x > area.x0 + GIRTH && x < area.x1 - GIRTH && z > area.z0 + GIRTH && z < area.z1 - GIRTH &&
    !walls.some((b) => x > b.x0 - GIRTH && x < b.x1 + GIRTH && z > b.z0 - GIRTH && z < b.z1 + GIRTH);
  const at = (i: number): Spot2 => [area.x0 + ((i % w) + 0.5) * CELL, area.z0 + (Math.floor(i / w) + 0.5) * CELL];
  const grid = Uint8Array.from({ length: w * d }, (_, i) => (free(...at(i)) ? 1 : 0));

  const nearest = ([x, z]: Spot2) => {
    let best = -1;
    let gap = Infinity;
    for (let i = 0; i < grid.length; i++) {
      if (!grid[i]) continue;
      const [cx, cz] = at(i);
      const g = (cx - x) ** 2 + (cz - z) ** 2;
      if (g < gap) [best, gap] = [i, g];
    }
    return best;
  };
  const clear = (a: Spot2, b: Spot2) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05);
    for (let i = 1; i < n; i++) if (!free(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false;
    return true;
  };

  /** The corners to walk through, ending as near to `to` as a person can stand. */
  function path(from: Spot2, to: Spot2): Spot2[] {
    const a = nearest(from);
    const b = nearest(to);
    if (a < 0 || b < 0) return [];
    const last: Spot2 = free(...to) ? to : at(b);
    const cost = new Float32Array(grid.length).fill(Infinity);
    const back = new Int32Array(grid.length).fill(-1);
    const [bx, bz] = [b % w, Math.floor(b / w)];
    const guess = (i: number) => Math.hypot((i % w) - bx, Math.floor(i / w) - bz);
    const open: [number, number][] = [[guess(a), a]];
    cost[a] = 0;
    while (open.length) {
      let k = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i;
      const [, i] = open.splice(k, 1)[0];
      if (i === b) break;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const [x, z] = [(i % w) + dx, Math.floor(i / w) + dz];
          const j = z * w + x;
          if ((!dx && !dz) || x < 0 || z < 0 || x >= w || z >= d || !grid[j]) continue;
          if (dx && dz && (!grid[i + dx] || !grid[i + dz * w])) continue;
          const c = cost[i] + Math.hypot(dx, dz);
          if (c >= cost[j]) continue;
          cost[j] = c;
          back[j] = i;
          open.push([c + guess(j), j]);
        }
    }
    if (cost[b] === Infinity) return [];
    const cells: Spot2[] = [last];
    for (let i = b; i !== a && i >= 0; i = back[i]) cells.push(at(i));
    cells.push(from);
    cells.reverse();
    const out: Spot2[] = [];
    for (let i = 0; i < cells.length - 1; ) {
      let j = cells.length - 1;
      while (j > i + 1 && !clear(cells[i], cells[j])) j--;
      out.push(cells[j]);
      i = j;
    }
    return out;
  }
  return { free, path };
}
