import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  createStarterDesign,
  type CourseDesign,
} from '../../shared/editor/design.ts';
import { applyTool, portalHint } from './tools.ts';

const tap = (design: CourseDesign, col: number, row: number) =>
  applyTool(design, 'portal', col, row, true);

const portals = (design: CourseDesign) =>
  design.items
    .filter((i) => i.kind === 'portal')
    .map(({ col, pair, end }) => ({ col, pair, end }));

describe('the teleporter tool', () => {
  const start = createStarterDesign();

  test('places an entry, then its exit, then the next colour', () => {
    let design = start;
    for (const col of [3, 4, 5]) design = tap(design, col, 7);
    assert.deepEqual(portals(design), [
      { col: 3, pair: 0, end: 'in' },
      { col: 4, pair: 0, end: 'out' },
      { col: 5, pair: 1, end: 'in' },
    ]);
    assert.match(portalHint(design), /red exit/);
  });

  test('tapping a placed one swaps its pair’s entry and exit', () => {
    const placed = tap(tap(start, 3, 7), 4, 7);
    assert.deepEqual(portals(tap(placed, 4, 7)), [
      { col: 3, pair: 0, end: 'out' },
      { col: 4, pair: 0, end: 'in' },
    ]);
  });

  test('stops after three pairs', () => {
    let design = start;
    for (let col = 0; col < 7; col++) design = tap(design, col, 7);
    assert.equal(portals(design).length, 6);
    assert.match(portalHint(design), /All three pairs/);
  });
});
