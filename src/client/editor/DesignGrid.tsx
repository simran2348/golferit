import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  GRID_COLS,
  GRID_ROWS,
  type CourseDesign,
} from '../../shared/editor/design';
import { DesignMap } from './DesignMap';

/**
 * Cells may stretch to fill the space, up to these ratios. Phones need the
 * tall stretch; wide screens have room to keep cells close to square.
 */
const MAX_TALL_STRETCH = 2;
const MAX_WIDE_STRETCH = 1.25;

type DesignGridProps = {
  design: CourseDesign;
  /** Called once per stroke before the first paint (for undo). */
  onStrokeStart: () => void;
  onPaint: (col: number, row: number, strokeStart: boolean) => void;
};

type Size = { width: number; height: number };

/** Fill the space, letting cells stretch within the limits above. */
const gridSize = (space: Size): Size => {
  let cellWidth = space.width / GRID_COLS;
  let cellHeight = space.height / GRID_ROWS;
  cellHeight = Math.min(cellHeight, cellWidth * MAX_TALL_STRETCH);
  cellWidth = Math.min(cellWidth, cellHeight * MAX_WIDE_STRETCH);
  return { width: cellWidth * GRID_COLS, height: cellHeight * GRID_ROWS };
};

const cellAt = (event: PointerEvent<HTMLDivElement>) => {
  const rect = event.currentTarget.getBoundingClientRect();
  const col = Math.floor(
    ((event.clientX - rect.left) / rect.width) * GRID_COLS
  );
  const row = Math.floor(
    ((event.clientY - rect.top) / rect.height) * GRID_ROWS
  );
  if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return null;
  return { col, row, key: `${col},${row}` };
};

/**
 * Top-down grid. Press and drag to paint; one stroke = one undo step.
 * Pointer Events cover mouse, touch and pen; touch-action:none stops the
 * page from scrolling or zooming.
 */
export const DesignGrid = ({
  design,
  onStrokeStart,
  onPaint,
}: DesignGridProps) => {
  const spaceRef = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState<Size>({ width: 0, height: 0 });
  /** The finger or button painting now, and the cell it painted last. */
  const stroke = useRef<{ pointerId: number; key: string } | null>(null);

  useEffect(() => {
    const element = spaceRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setSpace({ width: element.clientWidth, height: element.clientHeight })
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const handleDown = (event: PointerEvent<HTMLDivElement>) => {
    if (stroke.current || event.button !== 0) return;
    const cell = cellAt(event);
    if (!cell) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    stroke.current = { pointerId: event.pointerId, key: cell.key };
    onStrokeStart();
    onPaint(cell.col, cell.row, true);
  };

  const handleMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = stroke.current;
    if (active?.pointerId !== event.pointerId) return;
    const cell = cellAt(event);
    if (!cell || cell.key === active.key) return;
    active.key = cell.key;
    onPaint(cell.col, cell.row, false);
  };

  const handleEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (stroke.current?.pointerId === event.pointerId) stroke.current = null;
  };

  const size = gridSize(space);
  return (
    <div
      ref={spaceRef}
      className="flex h-full w-full touch-none items-center justify-center overflow-hidden select-none"
    >
      {space.width > 0 ? (
        <div
          className="cursor-crosshair touch-none"
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleEnd}
          onPointerCancel={handleEnd}
        >
          <DesignMap
            design={design}
            width={size.width}
            height={size.height}
            className="overflow-hidden rounded-lg shadow-lg shadow-sky-900/20 sm:rounded-2xl"
          />
        </div>
      ) : null}
    </div>
  );
};
