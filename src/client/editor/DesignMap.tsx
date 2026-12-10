import {
  GRID_COLS,
  GRID_ROWS,
  PORTAL_PAIRS,
  tileAt,
  type CourseDesign,
  type TileKind,
} from '../../shared/editor/design';
import { portalColors } from '../portalColors';
import { ItemGlyph } from './ItemGlyph';

/** Grid lines: a darker shade of each tile colour so every cell reads. */
const TILE_LINES: Readonly<Record<TileKind, string>> = {
  empty: '#bfdcc8',
  track: '#55b43e',
  water: '#2394cc',
};
const TILE_COLORS = {
  empty: '#d9efe0',
  track: '#74d35a',
  water: '#3cb7f0',
} as const;

type DesignMapProps = {
  design: CourseDesign;
  width: number;
  height: number;
  className?: string;
};

/** Top-down drawing of a design: tiles, walls and items. */
export const DesignMap = ({
  design,
  width,
  height,
  className = '',
}: DesignMapProps) => {
  const cw = width / GRID_COLS;
  const ch = height / GRID_ROWS;
  /** Glyphs stay square: sized to the shorter side of a cell. */
  const unit = Math.min(cw, ch) / 10;

  const tiles = [];
  const walls: string[] = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const kind = tileAt(design, col, row);
      const x = col * cw;
      const y = row * ch;
      tiles.push(
        <rect
          key={`${col},${row}`}
          x={x}
          y={y}
          width={cw}
          height={ch}
          fill={TILE_COLORS[kind]}
          stroke={TILE_LINES[kind]}
          strokeWidth={(kind === 'empty' ? 0.3 : 0.45) * unit}
        />
      );
      if (kind === 'empty') continue;
      // Wall preview wherever playable tiles meet empty space.
      const open = (c: number, r: number) => tileAt(design, c, r) === 'empty';
      if (open(col, row - 1)) walls.push(`M${x} ${y}h${cw}`);
      if (open(col + 1, row)) walls.push(`M${x + cw} ${y}v${ch}`);
      if (open(col, row + 1)) walls.push(`M${x} ${y + ch}h${cw}`);
      if (open(col - 1, row)) walls.push(`M${x} ${y}v${ch}`);
    }
  }

  // A dashed arrow from each teleporter entry to its exit.
  const links = [];
  for (let pair = 0; pair < PORTAL_PAIRS; pair++) {
    const ends = design.items.filter(
      (i) => i.kind === 'portal' && i.pair === pair
    );
    const entry = ends.find((i) => i.end === 'in');
    const exit = ends.find((i) => i.end === 'out');
    if (!entry || !exit) continue;
    const ax = (entry.col + 0.5) * cw;
    const ay = (entry.row + 0.5) * ch;
    const bx = (exit.col + 0.5) * cw;
    const by = (exit.row + 0.5) * ch;
    const length = Math.hypot(bx - ax, by - ay);
    const gap = 4.8 * unit;
    if (length < gap * 2.5) continue;
    const ux = (bx - ax) / length;
    const uy = (by - ay) / length;
    const tipX = bx - ux * gap;
    const tipY = by - uy * gap;
    const head = 2.4 * unit;
    const color = portalColors(pair).ring;
    links.push(
      <g key={pair} opacity={0.9}>
        <line
          x1={ax + ux * gap}
          y1={ay + uy * gap}
          x2={tipX - ux * head * 0.6}
          y2={tipY - uy * head * 0.6}
          stroke={color}
          strokeWidth={0.9 * unit}
          strokeDasharray={`${2 * unit} ${1.4 * unit}`}
          strokeLinecap="round"
        />
        <path
          d={`M${tipX} ${tipY} L${tipX - ux * head - uy * head * 0.6} ${tipY - uy * head + ux * head * 0.6} L${tipX - ux * head + uy * head * 0.6} ${tipY - uy * head - ux * head * 0.6} Z`}
          fill={color}
        />
      </g>
    );
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={`block ${className}`}
      width={width}
      height={height}
      role="img"
      aria-label="Course map"
    >
      {tiles}
      <path
        d={walls.join('')}
        stroke="#a8692f"
        strokeWidth={1.4 * unit}
        strokeLinecap="square"
        fill="none"
      />
      {links}
      {design.items.map((item) =>
        item.kind === 'wall' ? (
          // Corner to corner of the real (possibly stretched) cell.
          <line
            key={`${item.kind}-${item.col}-${item.row}`}
            x1={item.col * cw}
            y1={(item.row + (item.rotation % 2 === 1 ? 1 : 0)) * ch}
            x2={(item.col + 1) * cw}
            y2={(item.row + (item.rotation % 2 === 1 ? 0 : 1)) * ch}
            stroke="#a8692f"
            strokeWidth={1.8 * unit}
            strokeLinecap="round"
          />
        ) : (
          <g
            key={`${item.kind}-${item.col}-${item.row}`}
            transform={`translate(${(item.col + 0.5) * cw} ${(item.row + 0.5) * ch}) scale(${unit}) translate(-5 -5)`}
          >
            <ItemGlyph
              kind={item.kind}
              rotation={item.rotation}
              x={0}
              y={0}
              pair={item.pair}
              end={item.end}
            />
          </g>
        )
      )}
    </svg>
  );
};
