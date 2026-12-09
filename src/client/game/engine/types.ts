import type { Vector3 } from 'three';

/** Anything that animates per frame. Called from the engine loop, never React. */
export type Updatable = {
  update: (elapsedSeconds: number, deltaSeconds: number) => void;
};

/** Fades to let the ball show through while it rolls inside. */
export type Fadeable = {
  update: (ball: Vector3, deltaSeconds: number) => void;
};
