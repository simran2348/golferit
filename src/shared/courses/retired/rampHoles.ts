import { fromMap } from '../designs';

// Holes built with the ramp, which the editor no longer offers.

/** Two pairs of ramps; too soft and the ball rolls back to you. */
export const RAMP_RALLY = fromMap(
  'ramp-rally',
  'Ramp Rally',
  3,
  [
    '..........',
    '....ttttt.',
    '....ttttt.',
    '....tt....',
    '....tt....',
    '....tt....',
    '....tt....',
    '....tt....',
    '....tt....',
    '....tt....',
    '....tt....',
    '..........',
    '..........',
    '..........',
  ],
  [
    ['tee', 4, 10],
    ['cup', 8, 1],
    ['ramp', 4, 7, 1],
    ['ramp', 5, 7, 1],
    ['ramp', 6, 1],
    ['ramp', 6, 2],
    ['wall', 4, 1, 1],
    ['bumper', 8, 2],
  ]
);

/** The lot: teleport shortcut, ramps, spinner, boost and a bunker. */
export const GRAND_TOUR = fromMap(
  'grand-tour',
  'Grand Tour',
  4,
  [
    '..........',
    '.....tttt.',
    '.....tttt.',
    '.....tt...',
    '.....tt...',
    '.....tt...',
    '.tttttt...',
    '.tttttt...',
    '.tt.......',
    '.tt.......',
    '.tt.......',
    '.tttt.....',
    '.tttt.....',
    '..........',
  ],
  [
    ['tee', 4, 12],
    ['cup', 8, 1],
    ['portal', 1, 12],
    ['portal', 6, 7],
    ['ramp', 1, 9, 1],
    ['ramp', 2, 9, 1],
    ['spinner', 3, 6],
    ['boost', 5, 4, 3],
    ['sand', 6, 2],
  ]
);
