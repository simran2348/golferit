import type {
  Bridge,
  CourseDefinition,
  Islet,
  Obstacle,
  SceneryItem,
  Vec2,
  WaterHazard,
} from '../types/course';
import { isPointInPolygon, offsetPolygon } from '../course/geometry';
import {
  GRID_COLS,
  GRID_ROWS,
  MAX_ITEMS,
  MAX_PAR,
  MIN_PAR,
  MIN_TRACK_TILES,
  NAME_MAX_LENGTH,
  PORTAL_NAMES,
  PORTAL_PAIRS,
  TILE_SIZE,
  inGrid,
  itemTile,
  tileAt,
  type CourseDesign,
  type EditorItem,
  type TileKind,
} from './design';
import { traceLoops, type Cell, type InSet } from './gridOutline';
import { islandOutlines } from './islands';

export type BuildResult =
  { ok: true; course: CourseDefinition } | { ok: false; errors: string[] };

const NAME_PATTERN = /^[\p{L}\p{N} '’&!?.,:-]+$/u;

/** Why a course can't have this name, or null if it can. */
export const courseNameError = (value: string): string | null => {
  const name = value.trim();
  if (name.length === 0) return 'Give your course a name.';
  if (name.length > NAME_MAX_LENGTH) return 'That name is too long.';
  if (!NAME_PATTERN.test(name)) {
    return 'Names can use letters, numbers, spaces and basic punctuation.';
  }
  return null;
};

/** Ponds sit this far inside their tiles so they never touch the walls. */
const WATER_INSET = 0.1;
const SLIDER_LENGTH = 0.9;
const SLIDER_WIDTH = 0.45;
const RAMP_HEIGHT = 0.15;
const RAMP_TOP_LENGTH = 0.25;
const SPINNER_ARM = 0.62;
const SPINNER_SPEED = 1.4;
const BRIDGE_WIDTH = 0.9;
/** Bridge ends reach this far onto dry track so the joins look solid. */
const BRIDGE_OVERHANG = WATER_INSET + 0.12;
const TUNNEL_INNER_WIDTH = 0.8;
const TUNNEL_OUTER_WIDTH = 1.4;
const SAND_SIZE = 1.3;
const BOOST_SIZE = 1.1;
const BOOST_SPEED = 9;
const PORTAL_RADIUS = 0.32;

const isPlayable = (kind: TileKind) => kind !== 'empty';

const cellKey = (col: number, row: number) => row * GRID_COLS + col;

/** 4-connected flood fill. */
const components = (inSet: InSet): Cell[][] => {
  const seen = new Set<number>();
  const result: Cell[][] = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const key = cellKey(col, row);
      if (!inSet(col, row) || seen.has(key)) continue;
      const group: Cell[] = [];
      const stack: Cell[] = [{ col, row }];
      seen.add(key);
      while (stack.length > 0) {
        const cell = stack.pop()!;
        group.push(cell);
        for (const [dc, dr] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const c = cell.col + dc;
          const r = cell.row + dr;
          const k = cellKey(c, r);
          if (inGrid(c, r) && inSet(c, r) && !seen.has(k)) {
            seen.add(k);
            stack.push({ col: c, row: r });
          }
        }
      }
      result.push(group);
    }
  }
  return result;
};

/** Two cells touching only at a corner make an ambiguous, pinched outline. */
const hasCornerOnlyContact = (inSet: InSet): boolean => {
  for (let row = -1; row < GRID_ROWS; row++) {
    for (let col = -1; col < GRID_COLS; col++) {
      const a = inSet(col, row);
      const b = inSet(col + 1, row);
      const c = inSet(col, row + 1);
      const d = inSet(col + 1, row + 1);
      if ((a && d && !b && !c) || (b && c && !a && !d)) return true;
    }
  }
  return false;
};

/** A teleporter pair as built from the design. */
type PortalLink = {
  pair: number;
  entry: EditorItem;
  exit: EditorItem;
  twoWay: boolean;
};

const portalName = (pair: number) => PORTAL_NAMES[pair] ?? 'portal';

/**
 * Match teleporter ends into pairs. Old courses have one unlabelled pair that
 * works both ways.
 */
const linkPortals = (
  items: readonly EditorItem[]
): { links: PortalLink[]; errors: string[] } => {
  const portals = items.filter((i) => i.kind === 'portal');
  const unlabelled = portals.filter((i) => i.end === undefined);
  if (unlabelled.length > 0) {
    const [entry, exit] = unlabelled;
    return unlabelled.length === 2 && portals.length === 2 && entry && exit
      ? { links: [{ pair: 0, entry, exit, twoWay: true }], errors: [] }
      : {
          links: [],
          errors: ['Portals come in pairs. Place exactly two.'],
        };
  }
  const links: PortalLink[] = [];
  const errors: string[] = [];
  for (let pair = 0; pair < PORTAL_PAIRS; pair++) {
    const ends = portals.filter((i) => i.pair === pair);
    if (ends.length === 0) continue;
    const entry = ends.find((i) => i.end === 'in');
    const exit = ends.find((i) => i.end === 'out');
    if (ends.length === 2 && entry && exit) {
      links.push({ pair, entry, exit, twoWay: false });
    } else {
      errors.push(
        `Place the ${portalName(pair)} portal’s ${entry ? 'exit' : 'entry'} too.`
      );
    }
  }
  return { links, errors };
};

/** Pieces reachable from `start` following the edges. */
const reachable = (
  start: number,
  edges: readonly (readonly [number, number])[]
): Set<number> => {
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length > 0) {
    const from = stack.pop()!;
    for (const [a, b] of edges) {
      if (a === from && !seen.has(b)) {
        seen.add(b);
        stack.push(b);
      }
    }
  }
  return seen;
};

/**
 * Separate pieces of track are fine as long as teleporters give the ball a
 * way from the tee's piece to the cup's. Pieces nothing leads to are just
 * scenery. A teleporter must never strand the ball where it can't go on.
 */
const pieceErrors = (
  pieceOf: (item: EditorItem) => number,
  teePiece: number,
  cupPiece: number,
  links: readonly PortalLink[]
): string[] => {
  const edges = links.flatMap(({ entry, exit, twoWay }) => {
    const pair = [pieceOf(entry), pieceOf(exit)] as const;
    return twoWay ? [pair, [pair[1], pair[0]] as const] : [pair];
  });
  const fromTee = reachable(teePiece, edges);
  if (!fromTee.has(cupPiece)) {
    // An entry on the cup's side and its exit on the tee's: the wrong way.
    const backwards = links.find(
      (link) =>
        fromTee.has(pieceOf(link.exit)) && !fromTee.has(pieceOf(link.entry))
    );
    return [
      backwards
        ? `The ${portalName(backwards.pair)} portal points the wrong way: its entry goes on the tee’s side, its exit on the cup’s. Tap it to swap.`
        : 'The tee and the cup are on separate pieces of track. Join them, or link them with a portal: entry on the tee’s side, exit on the cup’s.',
    ];
  }
  const toCup = reachable(
    cupPiece,
    edges.map(([from, to]) => [to, from] as const)
  );
  const deadEnd = links.find(
    (link) => fromTee.has(pieceOf(link.exit)) && !toCup.has(pieceOf(link.exit))
  );
  if (deadEnd) {
    return [
      `The ${portalName(deadEnd.pair)} portal leads to a dead end: the ball can’t get to the cup from there. Add a portal from there toward the cup.`,
    ];
  }
  return [];
};

const ITEM_NAMES: Readonly<Record<EditorItem['kind'], string>> = {
  tee: 'Tee',
  cup: 'Cup',
  bumper: 'Bumper',
  windmill: 'Windmill',
  slider: 'Slider',
  ramp: 'Ramp',
  spinner: 'Spinner',
  wall: 'Angle wall',
  bridge: 'Bridge',
  tunnel: 'Tunnel',
  sand: 'Sand trap',
  boost: 'Boost pad',
  portal: 'Portal',
};

const describeItem = (item: EditorItem) => ITEM_NAMES[item.kind];

/**
 * Turn an editor design into a playable course, or explain why it isn't one.
 * Pure and deterministic: the client previews with it and the server
 * re-runs it on publish, so a tampered client can't sneak in a bad course.
 */
export const buildCourseFromDesign = (
  design: CourseDesign,
  id: string
): BuildResult => {
  const errors: string[] = [];
  const kindAt = (col: number, row: number) => tileAt(design, col, row);
  const playable: InSet = (c, r) => isPlayable(kindAt(c, r));
  const water: InSet = (c, r) => kindAt(c, r) === 'water';

  const name = design.name.trim();
  const nameError = courseNameError(name);
  if (nameError) errors.push(nameError);
  if (design.par < MIN_PAR || design.par > MAX_PAR) {
    errors.push(`Par must be between ${MIN_PAR} and ${MAX_PAR}.`);
  }

  let trackCount = 0;
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (kindAt(col, row) === 'track') trackCount++;
    }
  }
  if (trackCount < MIN_TRACK_TILES) {
    errors.push(`Paint at least ${MIN_TRACK_TILES} track tiles.`);
  }

  const regions = components(playable);
  if (hasCornerOnlyContact(playable)) {
    errors.push('Tiles can’t touch only at a corner. Join them along an edge.');
  }

  // Items
  if (design.items.length > MAX_ITEMS) {
    errors.push(`Use at most ${MAX_ITEMS} items.`);
  }
  const tees = design.items.filter((i) => i.kind === 'tee');
  const cups = design.items.filter((i) => i.kind === 'cup');
  if (tees.length !== 1) errors.push('Place exactly one tee.');
  if (cups.length !== 1) errors.push('Place exactly one cup.');
  const occupied = new Set<string>();
  for (const item of design.items) {
    const where = `${item.col},${item.row}`;
    if (occupied.has(where)) errors.push('Only one item per tile.');
    occupied.add(where);
    if (kindAt(item.col, item.row) !== itemTile(item.kind)) {
      errors.push(
        item.kind === 'bridge'
          ? 'Bridges must sit on water.'
          : `${describeItem(item)} must sit on track, not water or empty space.`
      );
    }
  }
  const { links, errors: portalErrors } = linkPortals(design.items);
  errors.push(...portalErrors);

  // Which piece of track each tile belongs to.
  const pieceAt = new Map<number, number>();
  regions.forEach((cells, piece) => {
    for (const { col, row } of cells) pieceAt.set(cellKey(col, row), piece);
  });
  const pieceOf = (item: EditorItem) =>
    pieceAt.get(cellKey(item.col, item.row)) ?? -1;
  const tee = tees[0];
  const cup = cups[0];
  if (errors.length > 0 || !tee || !cup || regions.length === 0) {
    return { ok: false, errors: [...new Set(errors)] };
  }
  const teePiece = pieceOf(tee);
  const pieceProblems = pieceErrors(pieceOf, teePiece, pieceOf(cup), links);
  if (pieceProblems.length > 0) return { ok: false, errors: pieceProblems };

  // The tee's piece first, then the rest in grid order.
  const pieces = [
    regions[teePiece]!,
    ...regions.filter((_, i) => i !== teePiece),
  ];
  const loops = pieces.map((cells) => traceLoops(cells, playable));
  if (loops.some((pieceLoops) => pieceLoops.length !== 1)) {
    return {
      ok: false,
      errors: ['Track can’t surround empty space. Fill the gap or open it up.'],
    };
  }

  // Centre the course on its bounding box.
  let minC = Infinity;
  let maxC = -Infinity;
  let minR = Infinity;
  let maxR = -Infinity;
  for (const { col, row } of pieces.flat()) {
    minC = Math.min(minC, col);
    maxC = Math.max(maxC, col);
    minR = Math.min(minR, row);
    maxR = Math.max(maxR, row);
  }
  const centerC = (minC + maxC + 1) / 2;
  const centerR = (minR + maxR + 1) / 2;
  const corner = (p: Vec2): Vec2 => ({
    x: (p.x - centerC) * TILE_SIZE,
    z: (p.z - centerR) * TILE_SIZE,
  });
  const tileCenter = (col: number, row: number): Vec2 => ({
    x: (col + 0.5 - centerC) * TILE_SIZE,
    z: (row + 0.5 - centerR) * TILE_SIZE,
  });

  const outlines = loops.map((pieceLoops) => pieceLoops[0]!.map(corner));
  const islands = islandOutlines(pieces).map((island) => island.map(corner));

  const ponds: WaterHazard[] = [];
  for (const [i, pond] of components(water).entries()) {
    const pondLoops = traceLoops(pond, water);
    if (pondLoops.length !== 1) {
      return {
        ok: false,
        errors: [
          'Water can’t surround track. Leave the island connected by land.',
        ],
      };
    }
    ponds.push({
      id: `pond-${i}`,
      outline: offsetPolygon(pondLoops[0]!.map(corner), -WATER_INSET),
    });
  }

  const obstacles: Obstacle[] = [];
  const bridges: Bridge[] = [];
  const isBridge = (col: number, row: number, horizontal: boolean) =>
    design.items.some(
      (other) =>
        other.kind === 'bridge' &&
        other.col === col &&
        other.row === row &&
        (other.rotation % 2 === 0) === horizontal
    );
  design.items.forEach((item, i) => {
    const center = tileCenter(item.col, item.row);
    const rotationY = (-item.rotation * Math.PI) / 2;
    switch (item.kind) {
      case 'bumper':
        obstacles.push({
          kind: 'bumper',
          id: `bumper-${i}`,
          position: center,
          radius: 0.3,
        });
        break;
      case 'windmill':
        obstacles.push({
          kind: 'windmill',
          id: `windmill-${i}`,
          position: center,
          rotationY,
          bladeSpeed: 1.1,
        });
        break;
      case 'slider': {
        // Sweep the straight run of open tiles it sits in (up to 2 each way).
        const horizontal = item.rotation % 2 === 0;
        const step = (n: number) =>
          horizontal
            ? playable(item.col + n, item.row)
            : playable(item.col, item.row + n);
        let lo = 0;
        let hi = 0;
        while (lo > -2 && step(lo - 1)) lo--;
        while (hi < 2 && step(hi + 1)) hi++;
        const runTiles = hi - lo + 1;
        const offset = ((lo + hi) / 2) * TILE_SIZE;
        obstacles.push({
          kind: 'slider',
          id: `slider-${i}`,
          position: horizontal
            ? { x: center.x + offset, z: center.z }
            : { x: center.x, z: center.z + offset },
          rotationY: horizontal ? 0 : -Math.PI / 2,
          travel: Math.max(
            (runTiles * TILE_SIZE - SLIDER_LENGTH) / 2 - 0.05,
            0.2
          ),
          speed: 1.6,
          phase: (item.col * 3 + item.row * 7) % 6,
          length: SLIDER_LENGTH,
          width: SLIDER_WIDTH,
        });
        break;
      }
      case 'ramp':
        obstacles.push({
          kind: 'ramp',
          id: `ramp-${i}`,
          position: center,
          rotationY: item.rotation % 2 === 0 ? 0 : -Math.PI / 2,
          length: TILE_SIZE,
          width: TILE_SIZE,
          height: RAMP_HEIGHT,
          topLength: RAMP_TOP_LENGTH,
        });
        break;
      case 'spinner':
        obstacles.push({
          kind: 'spinner',
          id: `spinner-${i}`,
          position: center,
          armLength: SPINNER_ARM,
          // Rotation 0 spins clockwise seen from above (negative yaw rate).
          speed: item.rotation % 2 === 0 ? -SPINNER_SPEED : SPINNER_SPEED,
          phase: ((item.col * 5 + item.row * 3) % 7) * 0.45,
        });
        break;
      case 'wall': {
        // Corner to corner across the tile: rotation 0 is `\`, 1 is `/`.
        const slash = item.rotation % 2 === 1;
        obstacles.push({
          kind: 'wall',
          id: `wall-${i}`,
          from: corner({ x: item.col, z: slash ? item.row + 1 : item.row }),
          to: corner({ x: item.col + 1, z: slash ? item.row : item.row + 1 }),
        });
        break;
      }
      case 'bridge': {
        // Rotation 0 carries the ball left/right. Consecutive bridges join
        // edge to edge; free ends reach a little onto the dry track.
        const horizontal = item.rotation % 2 === 0;
        const [dc, dr] = horizontal ? [1, 0] : [0, 1];
        const half = TILE_SIZE / 2;
        const back = isBridge(item.col - dc, item.row - dr, horizontal)
          ? half
          : half + BRIDGE_OVERHANG;
        const front = isBridge(item.col + dc, item.row + dr, horizontal)
          ? half
          : half + BRIDGE_OVERHANG;
        bridges.push({
          id: `bridge-${i}`,
          from: { x: center.x - dc * back, z: center.z - dr * back },
          to: { x: center.x + dc * front, z: center.z + dr * front },
          width: BRIDGE_WIDTH,
        });
        break;
      }
      case 'tunnel':
        obstacles.push({
          kind: 'tunnel',
          id: `tunnel-${i}`,
          position: center,
          rotationY: item.rotation % 2 === 0 ? 0 : -Math.PI / 2,
          length: TILE_SIZE,
          innerWidth: TUNNEL_INNER_WIDTH,
          outerWidth: TUNNEL_OUTER_WIDTH,
        });
        break;
      case 'sand':
        obstacles.push({
          kind: 'sand',
          id: `sand-${i}`,
          position: center,
          size: SAND_SIZE,
        });
        break;
      case 'boost':
        obstacles.push({
          kind: 'boost',
          id: `boost-${i}`,
          position: center,
          // Rotation 0 points right; each turn is a quarter clockwise.
          rotationY,
          size: BOOST_SIZE,
          speed: BOOST_SPEED,
        });
        break;
      case 'tee':
      case 'cup':
      case 'portal':
        break;
    }
  });
  for (const { pair, entry, exit, twoWay } of links) {
    obstacles.push({
      kind: 'portal',
      id: `portal-${pair}`,
      pair,
      entry: tileCenter(entry.col, entry.row),
      exit: tileCenter(exit.col, exit.row),
      radius: PORTAL_RADIUS,
      twoWay,
    });
  }

  return {
    ok: true,
    course: {
      id,
      name,
      par: design.par,
      outlines,
      islands,
      tee: tileCenter(tee.col, tee.row),
      cup: tileCenter(cup.col, cup.row),
      water: ponds,
      bridges,
      obstacles,
      scenery: decorate(outlines, islands),
      islets: islets(islands),
    },
  };
};

/** Rough this wide stays clear of trees beside any track. */
const SCENERY_CLEARANCE = 0.6;
/** And this far in from the island's edge, so nothing hangs over the sky. */
const SCENERY_EDGE = 0.45;

/** Trees and rocks on the island rough, spaced out, deterministic. */
const decorate = (
  outlines: readonly Vec2[][],
  islands: readonly Vec2[][]
): SceneryItem[] => {
  const candidates: Vec2[] = [];
  for (const outline of outlines) {
    const ring = offsetPolygon(outline, 0.75);
    ring.forEach((p, i) => {
      const next = ring[(i + 1) % ring.length]!;
      candidates.push(p, { x: (p.x + next.x) / 2, z: (p.z + next.z) / 2 });
    });
  }
  const limit = Math.min(10 + 4 * (outlines.length - 1), 16);
  const placed: SceneryItem[] = [];
  for (const [i, p] of candidates.entries()) {
    if (placed.length >= limit) break;
    const onIsland = islands.some(
      (island) =>
        isPointInPolygon(p, island) &&
        distanceToPolygon(p, island) >= SCENERY_EDGE
    );
    if (!onIsland) continue;
    const nearTrack = outlines.some(
      (outline) =>
        isPointInPolygon(p, outline) ||
        distanceToPolygon(p, outline) < SCENERY_CLEARANCE
    );
    if (nearTrack) continue;
    if (
      placed.some(
        (s) => Math.hypot(s.position.x - p.x, s.position.z - p.z) < 1.6
      )
    ) {
      continue;
    }
    placed.push({
      kind: i % 3 === 2 ? 'rock' : 'tree',
      position: p,
      scale: 0.75 + ((i * 37) % 10) / 25,
    });
  }
  return placed;
};

/** Clear air between the course island's edge and an islet's rim. */
const ISLET_GAP = 1.4;
/** And between two islets. */
const ISLET_SPACING = 0.9;

/** Sizes, heights and props, cycled; the first islet is the cat's. */
const ISLET_KINDS: readonly Pick<Islet, 'radius' | 'scenery'>[] = [
  {
    radius: 1.6,
    scenery: [{ kind: 'tree', position: { x: 0, z: 0 }, scale: 1 }],
  },
  {
    radius: 1.2,
    scenery: [{ kind: 'rock', position: { x: 0.2, z: 0 }, scale: 0.7 }],
  },
  {
    radius: 1.0,
    scenery: [{ kind: 'tree', position: { x: 0, z: 0.1 }, scale: 0.7 }],
  },
  {
    radius: 0.8,
    scenery: [
      { kind: 'rock', position: { x: -0.15, z: 0.1 }, scale: 0.5 },
      { kind: 'rock', position: { x: 0.25, z: -0.15 }, scale: 0.35 },
    ],
  },
  {
    radius: 1.3,
    scenery: [
      { kind: 'tree', position: { x: -0.3, z: 0 }, scale: 0.85 },
      { kind: 'rock', position: { x: 0.55, z: 0.2 }, scale: 0.45 },
    ],
  },
  { radius: 0.6, scenery: [] },
];
const ISLET_HEIGHTS = [-1.7, -2.4, -1.4, -2.8, -2.0, -2.6];

const distanceToSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSq = dx * dx + dz * dz;
  const t =
    lengthSq === 0
      ? 0
      : Math.min(
          Math.max(((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSq, 0),
          1
        );
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
};

const distanceToPolygon = (p: Vec2, polygon: readonly Vec2[]): number =>
  polygon.reduce(
    (best, a, i) =>
      Math.min(
        best,
        distanceToSegment(p, a, polygon[(i + 1) % polygon.length]!)
      ),
    Infinity
  );

/**
 * Small floating islands around the course: more for bigger courses, spread
 * evenly around it, each kept clear of the island's grass and of the others.
 * Deterministic, so every player sees the same sky.
 */
const islets = (islands: readonly Vec2[][]): Islet[] => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of islands.flat()) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  const center = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
  const perimeter = 2 * (maxX - minX + maxZ - minZ);
  const count = Math.min(Math.max(Math.floor(perimeter / 11), 2), 6);

  const placed: Islet[] = [];
  for (let i = 0; i < count; i++) {
    const kind = ISLET_KINDS[i % ISLET_KINDS.length]!;
    // Start west (where the cat always lived), then go round, a little uneven.
    const angle =
      Math.PI + (i / count) * Math.PI * 2 + ((i * 0.61) % 0.5) - 0.25;
    const dir = { x: Math.cos(angle), z: Math.sin(angle) };
    for (let t = 0; t < 40; t += 0.2) {
      const p = { x: center.x + dir.x * t, z: center.z + dir.z * t };
      const tooClose = islands.some(
        (island) =>
          isPointInPolygon(p, island) ||
          distanceToPolygon(p, island) < kind.radius + ISLET_GAP
      );
      if (tooClose) continue;
      const crowded = placed.some(
        (other) =>
          Math.hypot(other.position.x - p.x, other.position.z - p.z) <
          other.radius + kind.radius + ISLET_SPACING
      );
      if (crowded) continue;
      placed.push({
        id: `islet-${i}`,
        position: {
          x: p.x,
          y: ISLET_HEIGHTS[i % ISLET_HEIGHTS.length]!,
          z: p.z,
        },
        radius: kind.radius,
        scenery: kind.scenery,
      });
      break;
    }
  }
  return placed;
};
