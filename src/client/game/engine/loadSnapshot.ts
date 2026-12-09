type SnapshotModule = typeof import('./snapshot');

let snapshotModule: Promise<SnapshotModule> | null = null;

/**
 * Three.js and the snapshot renderer, fetched once. Call early (the splash
 * does at startup) so the download overlaps the first render. A failed load
 * is not cached, so a later call can retry.
 */
export const loadSnapshot = (): Promise<SnapshotModule> => {
  snapshotModule ??= import('./snapshot').catch((error: unknown) => {
    snapshotModule = null;
    throw error;
  });
  return snapshotModule;
};
