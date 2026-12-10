/**
 * Teleporter colours by pair (purple, red, yellow), shared by the 3D scene
 * and the editor. Kept free of three.js so the editor UI can use it cheaply.
 */
export type PortalColors = {
  /** The rim and the aura. */
  ring: string;
  /** Deep inside the entry's swirl. */
  core: string;
  /** Sparks, glitter and the exit's bright centre. */
  glow: string;
};

const PORTAL_COLORS: readonly PortalColors[] = [
  { ring: '#b07cff', core: '#1d0b38', glow: '#eadcff' },
  { ring: '#ff4d5e', core: '#3a070f', glow: '#ffd6da' },
  { ring: '#ffc93c', core: '#3a2a03', glow: '#fff5cc' },
];

export const portalColors = (pair: number): PortalColors =>
  PORTAL_COLORS[pair] ?? PORTAL_COLORS[0]!;
