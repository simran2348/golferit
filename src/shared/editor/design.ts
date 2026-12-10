/**
 * Course editor data model. Players paint tiles on a grid and drop items on
 * tiles; `buildCourseFromDesign` turns that into a regular CourseDefinition.
 * Kept small and JSON-friendly so drafts store cheaply in Redis.
 */

export const GRID_COLS = 15;
export const GRID_ROWS = 15;
/** The first grid. Saved drafts and published posts may still use it. */
const OLD_GRID_COLS = 10;
const OLD_GRID_ROWS = 14;
/** World units per tile (the ball is 0.36 across). */
export const TILE_SIZE = 1.5;

export const MIN_TRACK_TILES = 6;
export const MAX_ITEMS = 16;
export const MIN_PAR = 2;
export const MAX_PAR = 6;
export const NAME_MAX_LENGTH = 32;

/** One character per tile, row-major. */
export const TILE_CHARS = { empty: '.', track: 't', water: 'w' } as const;
export type TileKind = keyof typeof TILE_CHARS;

/** Quarter turns clockwise when seen from above. */
export type Rotation = 0 | 1 | 2 | 3;

export type ItemKind =
  | 'tee'
  | 'cup'
  | 'bumper'
  | 'windmill'
  | 'slider'
  | 'ramp'
  | 'spinner'
  | 'wall'
  | 'bridge'
  | 'tunnel'
  | 'sand'
  | 'boost'
  | 'portal';

/** Teleporter pairs, in the order the editor hands them out. */
export const PORTAL_PAIRS = 3;
export const PORTAL_NAMES = ['purple', 'red', 'yellow'] as const;
export type PortalPair = 0 | 1 | 2;
/** The ball goes in at `in` and comes out at `out` (never the other way). */
export type PortalEnd = 'in' | 'out';

export type EditorItem = {
  kind: ItemKind;
  col: number;
  row: number;
  rotation: Rotation;
  /**
   * Teleporters only: which pair, and which end. Missing on courses from
   * before one-way teleporters, whose single pair works both ways.
   */
  pair?: PortalPair;
  end?: PortalEnd;
};

export type CourseDesign = {
  version: 1;
  name: string;
  par: number;
  /** GRID_COLS * GRID_ROWS characters from TILE_CHARS. */
  tiles: string;
  items: EditorItem[];
};

/**
 * How many distinct orientations each item has; tapping a placed item cycles
 * through them. 1 = no orientation. For the spinner the two states are spin
 * directions (clockwise / counter-clockwise); for the wall, `\` and `/`;
 * for the boost pad, the four arrow directions.
 */
export const ORIENTATIONS: Readonly<Record<ItemKind, number>> = {
  tee: 1,
  cup: 1,
  bumper: 1,
  windmill: 4,
  slider: 2,
  ramp: 2,
  spinner: 2,
  wall: 2,
  bridge: 2,
  tunnel: 2,
  sand: 1,
  boost: 4,
  portal: 1,
};
/**
 * No longer offered in the editor or accepted in new courses. Still parsed,
 * built and playable, because published posts carry their own design.
 */
export const RETIRED_ITEMS: ReadonlySet<ItemKind> = new Set(['ramp']);

/** Drop retired items (their track stays). Same object if there are none. */
export const withoutRetiredItems = (design: CourseDesign): CourseDesign =>
  design.items.some((i) => RETIRED_ITEMS.has(i.kind))
    ? {
        ...design,
        items: design.items.filter((i) => !RETIRED_ITEMS.has(i.kind)),
      }
    : design;
/** Bridges sit on water; every other item sits on track. */
export const itemTile = (kind: ItemKind): TileKind =>
  kind === 'bridge' ? 'water' : 'track';
/** Exactly one of each is required. */
export const UNIQUE_ITEMS: ReadonlySet<ItemKind> = new Set(['tee', 'cup']);

export const tileIndex = (col: number, row: number) => row * GRID_COLS + col;

/**
 * Tile string for a map no bigger than the grid. Space is added only on the
 * right and below, so items keep their coordinates and the course built from
 * it is exactly the same.
 */
export const tilesFromRows = (rows: readonly string[]): string =>
  rows
    .map((row) => row.padEnd(GRID_COLS, TILE_CHARS.empty))
    .join('')
    .padEnd(GRID_COLS * GRID_ROWS, TILE_CHARS.empty);

const upgradeTiles = (tiles: string): string =>
  tiles.length === OLD_GRID_COLS * OLD_GRID_ROWS
    ? tilesFromRows(
        Array.from({ length: OLD_GRID_ROWS }, (_, row) =>
          tiles.slice(row * OLD_GRID_COLS, (row + 1) * OLD_GRID_COLS)
        )
      )
    : tiles;

export const inGrid = (col: number, row: number) =>
  col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS;

export const tileAt = (
  design: CourseDesign,
  col: number,
  row: number
): TileKind => {
  if (!inGrid(col, row)) return 'empty';
  const char = design.tiles[tileIndex(col, row)];
  return char === TILE_CHARS.track
    ? 'track'
    : char === TILE_CHARS.water
      ? 'water'
      : 'empty';
};

export const withTile = (
  design: CourseDesign,
  col: number,
  row: number,
  kind: TileKind
): CourseDesign => {
  if (!inGrid(col, row) || tileAt(design, col, row) === kind) return design;
  const i = tileIndex(col, row);
  return {
    ...design,
    tiles:
      design.tiles.slice(0, i) + TILE_CHARS[kind] + design.tiles.slice(i + 1),
  };
};

/** Stands in until the creator names the course, when publishing. */
export const PLACEHOLDER_NAME = 'My Course';

/** Starting draft: a short straight lane with tee and cup. */
export const createStarterDesign = (): CourseDesign => {
  let design: CourseDesign = {
    version: 1,
    name: PLACEHOLDER_NAME,
    par: 3,
    tiles: TILE_CHARS.empty.repeat(GRID_COLS * GRID_ROWS),
    items: [
      { kind: 'tee', col: 6, row: 10, rotation: 0 },
      { kind: 'cup', col: 6, row: 4, rotation: 0 },
    ],
  };
  for (let row = 3; row <= 11; row++) {
    for (const col of [6, 7]) design = withTile(design, col, row, 'track');
  }
  return design;
};

const ITEM_KINDS: ReadonlySet<string> = new Set(Object.keys(ORIENTATIONS));
const TILES_PATTERN = new RegExp(
  `^[${TILE_CHARS.empty}${TILE_CHARS.track}${TILE_CHARS.water}]{${GRID_COLS * GRID_ROWS}}$`
);

const isItemKind = (value: unknown): value is ItemKind =>
  typeof value === 'string' && ITEM_KINDS.has(value);

const isRotation = (value: unknown): value is Rotation =>
  value === 0 || value === 1 || value === 2 || value === 3;

const isPortalPair = (value: unknown): value is PortalPair =>
  value === 0 || value === 1 || value === 2;

const isPortalEnd = (value: unknown): value is PortalEnd =>
  value === 'in' || value === 'out';

const parseItem = (value: unknown): EditorItem | null => {
  if (typeof value !== 'object' || value === null) return null;
  if (!('kind' in value) || !isItemKind(value.kind)) return null;
  if (!('col' in value) || !Number.isInteger(value.col)) return null;
  if (!('row' in value) || !Number.isInteger(value.row)) return null;
  if (!('rotation' in value) || !isRotation(value.rotation)) return null;
  const col = Number(value.col);
  const row = Number(value.row);
  if (!inGrid(col, row)) return null;
  const item: EditorItem = {
    kind: value.kind,
    col,
    row,
    rotation: value.rotation,
  };
  if (item.kind !== 'portal' || !('end' in value)) return item;
  // A one-way teleporter end: both fields, or the item is malformed.
  if (!isPortalEnd(value.end)) return null;
  if (!('pair' in value) || !isPortalPair(value.pair)) return null;
  return { ...item, pair: value.pair, end: value.end };
};

/** The teleporter end the editor places next, or null when all are down. */
export const nextPortalSlot = (
  design: CourseDesign
): { pair: PortalPair; end: PortalEnd } | null => {
  const has = (pair: PortalPair, end: PortalEnd) =>
    design.items.some(
      (i) => i.kind === 'portal' && i.pair === pair && i.end === end
    );
  for (const pair of [0, 1, 2] satisfies PortalPair[]) {
    if (!has(pair, 'in')) return { pair, end: 'in' };
    if (!has(pair, 'out')) return { pair, end: 'out' };
  }
  return null;
};

/**
 * Old two-way teleporters (no pair or end) become the purple pair, entry
 * first, so the editor can work with them. Published posts keep theirs.
 */
export const withOneWayPortals = (design: CourseDesign): CourseDesign => {
  if (!design.items.some((i) => i.kind === 'portal' && i.end === undefined)) {
    return design;
  }
  let placed = 0;
  return {
    ...design,
    items: design.items.flatMap((item): EditorItem[] => {
      if (item.kind !== 'portal' || item.end !== undefined) return [item];
      placed += 1;
      if (placed > 2) return [];
      return [{ ...item, pair: 0, end: placed === 1 ? 'in' : 'out' }];
    }),
  };
};

/**
 * Structural parse of untrusted input (server drafts, Redis). Gameplay rules
 * (one tee, connected track, ...) are checked by `buildCourseFromDesign`.
 * Designs from the old, smaller grid come back on the current one.
 */
export const parseDesign = (value: unknown): CourseDesign | null => {
  if (typeof value !== 'object' || value === null) return null;
  if (!('version' in value) || value.version !== 1) return null;
  if (!('name' in value) || typeof value.name !== 'string') return null;
  if (value.name.length > NAME_MAX_LENGTH) return null;
  if (!('par' in value) || !Number.isInteger(value.par)) return null;
  if (!('tiles' in value) || typeof value.tiles !== 'string') return null;
  const tiles = upgradeTiles(value.tiles);
  if (!TILES_PATTERN.test(tiles)) return null;
  if (!('items' in value) || !Array.isArray(value.items)) return null;
  const rawItems: unknown[] = value.items;
  if (rawItems.length > MAX_ITEMS) return null;
  const items: EditorItem[] = [];
  for (const raw of rawItems) {
    const item = parseItem(raw);
    if (!item) return null;
    items.push(item);
  }
  const par = Number(value.par);
  if (par < MIN_PAR || par > MAX_PAR) return null;
  return { version: 1, name: value.name, par, tiles, items };
};
