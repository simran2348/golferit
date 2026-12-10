import type { Vec2 } from '../types/course';
import { ISLAND_AIR, ISLAND_MARGIN } from '../constants/game';
import { GRID_COLS, GRID_ROWS, TILE_SIZE } from './design';
import { traceLoops, type Cell } from './gridOutline';

/*
 * Each piece of track floats on its own grass island. Islands are worked out
 * on a grid of quarter tiles: a piece claims the cells within ISLAND_MARGIN
 * of it that are clearly nearer to it than to any other piece. Neighbouring
 * islands keep ISLAND_AIR of open sky between them when there's room; tracks
 * closer than that keep just a thin rim each (wide enough for the wall posts)
 * and a narrower gap.
 */
const STEPS = 4;
/** In quarter-tile steps. */
const REACH = Math.round((ISLAND_MARGIN / TILE_SIZE) * STEPS);
const AIR = Math.round((ISLAND_AIR / TILE_SIZE) * STEPS);
/** Tracks one tile apart: a quarter-tile rim each and half a tile of sky. */
const MIN_RIM = 1;
const MIN_AIR = 2;
const PAD = REACH + AIR + 1;
const WIDTH = GRID_COLS * STEPS + 2 * PAD;
const HEIGHT = GRID_ROWS * STEPS + 2 * PAD;
/** Farther than any distance the fields measure. */
const FAR = 127;

const inArea = (x: number, z: number) =>
  x >= -PAD &&
  x < GRID_COLS * STEPS + PAD &&
  z >= -PAD &&
  z < GRID_ROWS * STEPS + PAD;
const index = (x: number, z: number) => (z + PAD) * WIDTH + x + PAD;

const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const AROUND = [...SIDES, [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** The quarter cells under a piece's tiles. */
const trackCells = (piece: readonly Cell[]): Cell[] =>
  piece.flatMap(({ col, row }) =>
    Array.from({ length: STEPS * STEPS }, (_, i) => ({
      col: col * STEPS + (i % STEPS),
      row: row * STEPS + Math.floor(i / STEPS),
    }))
  );

/**
 * Steps from each quarter cell to the piece (diagonal steps count as one, so
 * the grass keeps square corners like the track), up to REACH + AIR.
 */
const distanceField = (track: readonly Cell[]): Int8Array => {
  const field = new Int8Array(WIDTH * HEIGHT).fill(FAR);
  let frontier = track;
  for (const { col, row } of track) field[index(col, row)] = 0;
  for (let step = 1; step <= REACH + AIR && frontier.length > 0; step++) {
    const next: Cell[] = [];
    for (const { col, row } of frontier) {
      for (const [dx, dz] of AROUND) {
        const x = col + dx;
        const z = row + dz;
        if (!inArea(x, z) || field[index(x, z)] !== FAR) continue;
        field[index(x, z)] = step;
        next.push({ col: x, row: z });
      }
    }
    frontier = next;
  }
  return field;
};

type Region = { cells: Set<number>; track: readonly Cell[] };

const toCell = (key: number): Cell => ({
  col: (key % WIDTH) - PAD,
  row: Math.floor(key / WIDTH) - PAD,
});

/** The cells 4-connected to `start` inside the set (or outside it). */
const flood = (
  start: number,
  include: (key: number) => boolean,
  seen: Set<number>
): number[] => {
  const group = [start];
  seen.add(start);
  for (let i = 0; i < group.length; i++) {
    const { col, row } = toCell(group[i]!);
    for (const [dx, dz] of SIDES) {
      const x = col + dx;
      const z = row + dz;
      if (!inArea(x, z)) continue;
      const key = index(x, z);
      if (seen.has(key) || !include(key)) continue;
      seen.add(key);
      group.push(key);
    }
  }
  return group;
};

/**
 * Tidy a piece's grass so it traces to one clean outline: no cells touching
 * only at a corner, no stray bits, no enclosed gaps. Returns the pieces whose
 * track sat in a gap that was filled (they share this island).
 */
const tidy = (
  region: Region,
  field: Int8Array,
  trackOwner: ReadonlyMap<number, number>
): Set<number> => {
  const { cells } = region;
  const has = (x: number, z: number) => inArea(x, z) && cells.has(index(x, z));
  // Cut corner-only contacts, dropping whichever cell is farther out.
  for (let changed = true; changed;) {
    changed = false;
    for (let z = -PAD; z < GRID_ROWS * STEPS + PAD - 1; z++) {
      for (let x = -PAD; x < GRID_COLS * STEPS + PAD - 1; x++) {
        const a = has(x, z);
        const b = has(x + 1, z);
        const c = has(x, z + 1);
        const d = has(x + 1, z + 1);
        const pair: [number, number] | null =
          a && d && !b && !c
            ? [index(x, z), index(x + 1, z + 1)]
            : b && c && !a && !d
              ? [index(x + 1, z), index(x, z + 1)]
              : null;
        if (!pair) continue;
        const [p, q] = pair;
        cells.delete((field[p] ?? 0) >= (field[q] ?? 0) ? p : q);
        changed = true;
      }
    }
  }
  // Keep the part under the track.
  const [first] = region.track;
  const main = new Set(
    first
      ? flood(index(first.col, first.row), (k) => cells.has(k), new Set())
      : []
  );
  for (const key of [...cells]) if (!main.has(key)) cells.delete(key);
  // Fill enclosed gaps: whatever the open sky can't reach.
  const outside = new Set<number>();
  for (let z = -PAD; z < GRID_ROWS * STEPS + PAD; z++) {
    for (let x = -PAD; x < GRID_COLS * STEPS + PAD; x++) {
      const edge =
        x === -PAD ||
        z === -PAD ||
        x === GRID_COLS * STEPS + PAD - 1 ||
        z === GRID_ROWS * STEPS + PAD - 1;
      const key = index(x, z);
      if (edge && !cells.has(key) && !outside.has(key)) {
        flood(key, (k) => !cells.has(k), outside);
      }
    }
  }
  const absorbed = new Set<number>();
  for (let key = 0; key < WIDTH * HEIGHT; key++) {
    if (cells.has(key) || outside.has(key)) continue;
    cells.add(key);
    const owner = trackOwner.get(key);
    if (owner !== undefined) absorbed.add(owner);
  }
  return absorbed;
};

/**
 * Straighten staircases (three or more single-cell zigzag steps, where two
 * islands' edges meet at an angle) into diagonal edges. Single steps and
 * notches stay as they are.
 */
const smoothStairs = (loop: readonly Vec2[]): Vec2[] => {
  const n = loop.length;
  const at = (i: number): Vec2 => loop[((i % n) + n) % n]!;
  /** Segment i runs from point i to point i + 1. */
  const isStep = (i: number) => {
    const a = at(i);
    const b = at(i + 1);
    return Math.abs(b.x - a.x) + Math.abs(b.z - a.z) === 1;
  };
  /** Which way the outline turns at point i. */
  const turn = (i: number) => {
    const a = at(i - 1);
    const b = at(i);
    const c = at(i + 1);
    return Math.sign((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x));
  };
  const keep = loop.map((_, i) => {
    if (!isStep(i - 1) || !isStep(i)) return true;
    const t = turn(i);
    const stairBefore = isStep(i - 2) && turn(i - 1) === -t;
    const stairAfter = isStep(i + 1) && turn(i + 1) === -t;
    return !(stairBefore || stairAfter);
  });
  return keep.filter(Boolean).length >= 3
    ? loop.filter((_, i) => keep[i])
    : [...loop];
};

/**
 * One grass outline per piece of track, in tile coordinates. A piece tucked
 * inside another's grass (say in the mouth of a U) shares that island.
 */
export const islandOutlines = (pieces: readonly Cell[][]): Vec2[][] => {
  const tracks = pieces.map(trackCells);
  const fields = tracks.map(distanceField);
  const trackOwner = new Map<number, number>();
  tracks.forEach((track, piece) => {
    for (const { col, row } of track) trackOwner.set(index(col, row), piece);
  });

  const regions: Region[] = tracks.map((track, piece) => {
    const own = fields[piece]!;
    const cells = new Set<number>();
    for (let key = 0; key < WIDTH * HEIGHT; key++) {
      const steps = own[key] ?? FAR;
      if (steps > REACH) continue;
      // How much nearer this cell is to this piece than to the next nearest.
      let lead = FAR;
      fields.forEach((other, i) => {
        if (i !== piece) lead = Math.min(lead, (other[key] ?? FAR) - steps);
      });
      if (lead >= AIR || (steps <= MIN_RIM && lead >= MIN_AIR)) cells.add(key);
    }
    return { cells, track };
  });

  const absorbed = new Set<number>();
  regions.forEach((region, piece) => {
    for (const inner of tidy(region, fields[piece]!, trackOwner)) {
      if (inner !== piece) absorbed.add(inner);
    }
  });

  return regions.flatMap((region, piece) => {
    if (absorbed.has(piece)) return [];
    const cells = [...region.cells].map(toCell);
    const loops = traceLoops(cells, (x, z) =>
      inArea(x, z) ? region.cells.has(index(x, z)) : false
    );
    const outer = loops.reduce<Vec2[] | null>(
      (best, loop) => (!best || loop.length > best.length ? loop : best),
      null
    );
    return outer
      ? [smoothStairs(outer).map((p) => ({ x: p.x / STEPS, z: p.z / STEPS }))]
      : [];
  });
};
