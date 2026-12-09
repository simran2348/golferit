import type { PhysicsWorld } from './PhysicsWorld';

type PhysicsWorldConstructor = typeof PhysicsWorld;

let loading: Promise<PhysicsWorldConstructor> | null = null;

/**
 * Load Rapier and the physics world in a separate chunk. Rapier's WASM is a
 * separate binary file (~1.2 MB gzipped) that the browser compiles while it
 * downloads; importing the module instantiates it, so no init() is needed.
 * Keeping it out of the main bundle lets the course render immediately.
 * A failed load is not cached, so a later mount can retry.
 */
export const loadPhysics = (): Promise<PhysicsWorldConstructor> => {
  loading ??= import('./PhysicsWorld')
    .then((physicsModule) => physicsModule.PhysicsWorld)
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
};
