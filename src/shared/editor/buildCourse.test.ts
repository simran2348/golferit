import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isPointInPolygon, offsetPolygon } from '../course/geometry.ts';
import { boostDirection } from '../course/obstacles.ts';
import { isBallInWater } from '../course/rules.ts';
import { buildCourseFromDesign } from './buildCourse.ts';
import {
  GRID_COLS,
  GRID_ROWS,
  TILE_CHARS,
  createStarterDesign,
  withTile,
  type CourseDesign,
  type EditorItem,
  type ItemKind,
  type PortalEnd,
  type PortalPair,
  type Rotation,
} from './design.ts';

const errorsOf = (design: CourseDesign): string[] => {
  const result = buildCourseFromDesign(design, 'test');
  assert.equal(result.ok, false, 'expected the build to fail');
  return result.ok ? [] : result.errors;
};

const assertError = (design: CourseDesign, pattern: RegExp) => {
  const errors = errorsOf(design);
  assert.ok(
    errors.some((error) => pattern.test(error)),
    `expected ${pattern} in ${JSON.stringify(errors)}`
  );
};

/** A design with only the given track tiles and items. */
const designOf = (
  tiles: [number, number][],
  items: EditorItem[]
): CourseDesign => {
  let design: CourseDesign = {
    ...createStarterDesign(),
    tiles: TILE_CHARS.empty.repeat(GRID_COLS * GRID_ROWS),
    items,
  };
  for (const [col, row] of tiles) design = withTile(design, col, row, 'track');
  return design;
};

const tee = (col: number, row: number): EditorItem => ({
  kind: 'tee',
  col,
  row,
  rotation: 0,
});
const cup = (col: number, row: number): EditorItem => ({
  kind: 'cup',
  col,
  row,
  rotation: 0,
});

const at = (
  kind: ItemKind,
  col: number,
  row: number,
  rotation: Rotation = 0
): EditorItem => ({ kind, col, row, rotation });

const portal = (
  col: number,
  row: number,
  pair: PortalPair,
  end: PortalEnd
): EditorItem => ({ kind: 'portal', col, row, rotation: 0, pair, end });

/** Two-wide lanes down rows 3-11, one per starting column. */
const lanes = (cols: number[], items: EditorItem[]): CourseDesign => {
  const tiles: [number, number][] = [];
  for (const col of cols) {
    for (let row = 3; row <= 11; row++) tiles.push([col, row], [col + 1, row]);
  }
  return designOf(tiles, items);
};

/** A plain lane: cols 4-5, rows 3-11. */
const lane = (): CourseDesign => {
  const tiles: [number, number][] = [];
  for (let row = 3; row <= 11; row++) tiles.push([4, row], [5, row]);
  return designOf(tiles, [tee(4, 10), cup(4, 4)]);
};

/** The lane, with its cup moved onto a lone tile far from it. */
const cupApart = (): CourseDesign => {
  const design = withTile(lane(), 0, 0, 'track');
  return {
    ...design,
    items: design.items.map((i) => (i.kind === 'cup' ? cup(0, 0) : i)),
  };
};

/** The lane with water painted on some tiles. */
const withWater = (cells: [number, number][], extra: EditorItem[]) => {
  let design = lane();
  for (const [col, row] of cells) design = withTile(design, col, row, 'water');
  return { ...design, items: [...design.items, ...extra] };
};

describe('buildCourseFromDesign', () => {
  test('builds the starter design into a playable course', () => {
    const design = createStarterDesign();
    const result = buildCourseFromDesign(design, 'starter');
    assert.ok(result.ok);
    const { course } = result;
    assert.equal(course.id, 'starter');
    assert.equal(course.par, design.par);
    assert.equal(course.outlines.length, 1);
    assert.equal(course.islands.length, 1);
    assert.ok(isPointInPolygon(course.tee, course.outlines[0]!));
    assert.ok(isPointInPolygon(course.cup, course.outlines[0]!));
  });

  test('turns placed obstacles into course obstacles', () => {
    const design: CourseDesign = {
      ...lane(),
      items: [
        ...lane().items,
        { kind: 'ramp', col: 4, row: 7, rotation: 0 },
        { kind: 'spinner', col: 5, row: 8, rotation: 1 },
        { kind: 'wall', col: 5, row: 5, rotation: 0 },
      ],
    };
    const result = buildCourseFromDesign(design, 'items');
    assert.ok(result.ok);
    const kinds = result.course.obstacles.map((obstacle) => obstacle.kind);
    assert.deepEqual(kinds.sort(), ['ramp', 'spinner', 'wall']);
  });

  test('builds tunnels, sand, boost pads and a portal pair', () => {
    const design: CourseDesign = {
      ...lane(),
      items: [
        ...lane().items,
        at('tunnel', 4, 6, 1),
        at('sand', 5, 6),
        at('boost', 4, 8, 1),
        at('portal', 5, 9),
        at('portal', 5, 4),
      ],
    };
    const result = buildCourseFromDesign(design, 'new-items');
    assert.ok(result.ok);
    const kinds = result.course.obstacles.map((obstacle) => obstacle.kind);
    // The two portals become one linked obstacle.
    assert.deepEqual(kinds.sort(), ['boost', 'portal', 'sand', 'tunnel']);
    const boost = result.course.obstacles.find((o) => o.kind === 'boost');
    assert.ok(boost?.kind === 'boost');
    // Rotation 1 is a quarter turn clockwise from "right": down the screen.
    const dir = boostDirection(boost);
    assert.ok(Math.abs(dir.x) < 1e-9 && Math.abs(dir.z - 1) < 1e-9);
  });

  test('a bridge keeps the ball dry across its water tile', () => {
    const result = buildCourseFromDesign(
      withWater(
        [
          [4, 7],
          [5, 7],
        ],
        [at('bridge', 4, 7, 1)]
      ),
      'bridge'
    );
    assert.ok(result.ok);
    const { course } = result;
    assert.equal(course.bridges.length, 1);
    const bridge = course.bridges[0]!;
    const middle = {
      x: (bridge.from.x + bridge.to.x) / 2,
      z: (bridge.from.z + bridge.to.z) / 2,
    };
    assert.equal(isBallInWater(middle, course), false);
    // The tile beside it has no bridge.
    assert.equal(
      isBallInWater({ x: middle.x + 1.5, z: middle.z }, course),
      true
    );
  });

  test('bridges on neighbouring tiles join end to end', () => {
    const result = buildCourseFromDesign(
      withWater(
        [
          [4, 6],
          [4, 7],
        ],
        [at('bridge', 4, 6, 1), at('bridge', 4, 7, 1)]
      ),
      'bridges'
    );
    assert.ok(result.ok);
    const [first, second] = result.course.bridges;
    assert.ok(first && second);
    assert.deepEqual(first.to, second.from);
  });

  test('a bridge on dry track', () => {
    const design = lane();
    assertError(
      { ...design, items: [...design.items, at('bridge', 4, 7)] },
      /Bridges must sit on water/
    );
  });

  test('a lone portal entry', () => {
    const design = lane();
    assertError(
      { ...design, items: [...design.items, portal(4, 7, 0, 'in')] },
      /purple portal’s exit/
    );
  });

  test('an old, unlabelled lone portal', () => {
    const design = lane();
    assertError(
      { ...design, items: [...design.items, at('portal', 4, 7)] },
      /Portals come in pairs/
    );
  });

  test('no tee', () => {
    const design = lane();
    assertError(
      { ...design, items: design.items.filter((i) => i.kind !== 'tee') },
      /exactly one tee/
    );
  });

  test('no cup', () => {
    const design = lane();
    assertError(
      { ...design, items: design.items.filter((i) => i.kind !== 'cup') },
      /exactly one cup/
    );
  });

  test('the cup on a piece of track the tee can’t reach', () => {
    assertError(cupApart(), /tee and the cup are on separate pieces/);
  });

  test('tiles touching only at a corner', () => {
    // (6,2) meets the lane's (5,3) at a corner only.
    assertError(withTile(lane(), 6, 2, 'track'), /touch only at a corner/);
  });

  test('track enclosing empty space', () => {
    const ring: [number, number][] = [];
    for (let i = 2; i <= 6; i++) ring.push([i, 2], [i, 6], [2, i], [6, i]);
    assertError(designOf(ring, [tee(2, 6), cup(6, 2)]), /surround empty space/);
  });

  test('too few track tiles', () => {
    const lane: [number, number][] = [
      [4, 4],
      [4, 5],
      [4, 6],
    ];
    assertError(
      designOf(lane, [tee(4, 6), cup(4, 4)]),
      /at least \d+ track tiles/
    );
  });

  test('item off the track', () => {
    const design = lane();
    assertError(
      {
        ...design,
        items: [
          ...design.items,
          { kind: 'bumper', col: 0, row: 0, rotation: 0 },
        ],
      },
      /must sit on track/
    );
  });

  test('each failure reports its own message', () => {
    const design = lane();
    const noTee = errorsOf({
      ...design,
      items: design.items.filter((i) => i.kind !== 'tee'),
    });
    const disconnected = errorsOf(cupApart());
    assert.equal(noTee.length, 1);
    assert.equal(disconnected.length, 1);
    assert.notEqual(noTee[0], disconnected[0]);
  });
});

describe('separate pieces of track', () => {
  const tees = (from: [number, number], to: [number, number]) => [
    tee(...from),
    cup(...to),
  ];

  test('a portal links the tee’s piece to the cup’s', () => {
    const result = buildCourseFromDesign(
      lanes(
        [1, 8],
        [
          ...tees([1, 10], [8, 4]),
          portal(2, 4, 0, 'in'),
          portal(9, 10, 0, 'out'),
        ]
      ),
      'split'
    );
    assert.ok(result.ok, JSON.stringify(!result.ok && result.errors));
    const { course } = result;
    assert.equal(course.outlines.length, 2);
    // The tee's piece comes first.
    assert.ok(isPointInPolygon(course.tee, course.outlines[0]!));
    assert.ok(isPointInPolygon(course.cup, course.outlines[1]!));
    // Far apart: each floats on its own island.
    assert.equal(course.islands.length, 2);
    const link = course.obstacles.find((o) => o.kind === 'portal');
    assert.ok(link?.kind === 'portal');
    assert.equal(link.twoWay, false);
    assert.ok(isPointInPolygon(link.entry, course.outlines[0]!));
    assert.ok(isPointInPolygon(link.exit, course.outlines[1]!));
  });

  test('every piece floats on its own island, even one tile apart', () => {
    const result = buildCourseFromDesign(
      lanes(
        [3, 6],
        [
          ...tees([3, 10], [6, 4]),
          portal(4, 4, 0, 'in'),
          portal(7, 10, 0, 'out'),
        ]
      ),
      'near'
    );
    assert.ok(result.ok);
    const { outlines, islands } = result.course;
    assert.equal(outlines.length, 2);
    assert.equal(islands.length, 2);
    // Each island holds its own piece and none of the other.
    for (const [i, island] of islands.entries()) {
      const own = outlines.filter((outline) =>
        outline.every((p) => isPointInPolygon(p, offsetPolygon(island, 0.01)))
      );
      assert.equal(own.length, 1, `island ${i}`);
    }
    // Open sky between them: the gap tile's middle is on neither island.
    const gap = {
      x:
        (Math.max(...outlines[0]!.map((p) => p.x)) +
          Math.min(...outlines[1]!.map((p) => p.x))) /
        2,
      z: 0,
    };
    assert.ok(!islands.some((island) => isPointInPolygon(gap, island)));
  });

  test('a piece inside another’s narrow-necked bend shares its island', () => {
    // A bottle: walls on cols 3 and 7, a floor on row 10 and lips on row 2
    // leaving a one-tile neck. The grass closes over the neck.
    const tiles: [number, number][] = [];
    for (let row = 2; row <= 10; row++) tiles.push([3, row], [7, row]);
    tiles.push([4, 10], [5, 10], [6, 10], [4, 2], [6, 2]);
    tiles.push([5, 6], [5, 7]);
    const result = buildCourseFromDesign(
      designOf(tiles, [
        tee(3, 9),
        cup(5, 6),
        portal(3, 3, 0, 'in'),
        portal(5, 7, 0, 'out'),
      ]),
      'nested'
    );
    assert.ok(result.ok, JSON.stringify(!result.ok && result.errors));
    assert.equal(result.course.outlines.length, 2);
    assert.equal(result.course.islands.length, 1);
  });

  test('an entry on the cup’s side points the wrong way', () => {
    assertError(
      lanes(
        [1, 8],
        [
          ...tees([1, 10], [8, 4]),
          portal(9, 10, 0, 'in'),
          portal(2, 4, 0, 'out'),
        ]
      ),
      /purple portal points the wrong way/
    );
  });

  test('pieces with no portal between them', () => {
    assertError(
      lanes([1, 8], tees([1, 10], [8, 4])),
      /separate pieces of track/
    );
  });

  test('a chain of portals through a middle piece', () => {
    const result = buildCourseFromDesign(
      lanes(
        [0, 5, 10],
        [
          ...tees([0, 10], [11, 4]),
          portal(1, 4, 0, 'in'),
          portal(5, 10, 0, 'out'),
          portal(6, 4, 1, 'in'),
          portal(10, 10, 1, 'out'),
        ]
      ),
      'chain'
    );
    assert.ok(result.ok, JSON.stringify(!result.ok && result.errors));
    assert.equal(result.course.outlines.length, 3);
    assert.deepEqual(
      result.course.obstacles.map((o) => o.kind === 'portal' && o.pair),
      [0, 1]
    );
  });

  test('a portal into a piece with no way on', () => {
    assertError(
      lanes(
        [0, 5, 10],
        [
          ...tees([0, 10], [11, 4]),
          portal(1, 4, 0, 'in'),
          portal(10, 10, 0, 'out'),
          portal(1, 7, 1, 'in'),
          portal(5, 10, 1, 'out'),
        ]
      ),
      /red portal leads to a dead end/
    );
  });

  test('one portal from the tee’s piece to the cup’s is enough', () => {
    // The middle piece has nothing on it and nothing leads there.
    const result = buildCourseFromDesign(
      lanes(
        [0, 5, 10],
        [
          ...tees([0, 10], [11, 4]),
          portal(1, 4, 0, 'in'),
          portal(10, 10, 0, 'out'),
        ]
      ),
      'skip-middle'
    );
    assert.ok(result.ok, JSON.stringify(!result.ok && result.errors));
    assert.equal(result.course.outlines.length, 3);
  });

  test('a piece nothing leads to, even with a portal out of it', () => {
    const result = buildCourseFromDesign(
      lanes(
        [0, 5, 10],
        [
          ...tees([0, 10], [11, 4]),
          portal(1, 4, 0, 'in'),
          portal(10, 10, 0, 'out'),
          portal(5, 10, 1, 'in'),
          portal(11, 7, 1, 'out'),
        ]
      ),
      'unreached'
    );
    assert.ok(result.ok, JSON.stringify(!result.ok && result.errors));
  });

  test('a stray tile of track on its own', () => {
    const result = buildCourseFromDesign(
      withTile(lane(), 0, 0, 'track'),
      'stray'
    );
    assert.ok(result.ok);
    assert.equal(result.course.outlines.length, 2);
  });

  test('a one-way shortcut within one piece', () => {
    const design = lane();
    const result = buildCourseFromDesign(
      {
        ...design,
        items: [
          ...design.items,
          portal(5, 10, 2, 'in'),
          portal(5, 5, 2, 'out'),
        ],
      },
      'shortcut'
    );
    assert.ok(result.ok);
    const link = result.course.obstacles.find((o) => o.kind === 'portal');
    assert.ok(link?.kind === 'portal');
    assert.equal(link.pair, 2);
  });

  test('an old unlabelled pair still works both ways', () => {
    const design = lane();
    const result = buildCourseFromDesign(
      {
        ...design,
        items: [...design.items, at('portal', 5, 9), at('portal', 5, 4)],
      },
      'legacy'
    );
    assert.ok(result.ok);
    const link = result.course.obstacles.find((o) => o.kind === 'portal');
    assert.ok(link?.kind === 'portal');
    assert.equal(link.twoWay, true);
  });
});
