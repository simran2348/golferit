import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
  type Vector3,
} from 'three';
import type { Updatable } from '../engine/types';

const BIRD_COUNT = 3;
/** Wingspan in world units: small next to the course, readable from afar. */
const BIRD_SCALE = 0.55;

/** One swept-back wing, from the shoulder (origin) out along +Z. */
const createWingGeometry = (side: 1 | -1): BufferGeometry => {
  const geometry = new BufferGeometry();
  // Leading edge, wing tip, trailing edge: a gull-like swept triangle pair.
  const positions = [
    0.12,
    0,
    0,
    0.02,
    0,
    side * 0.95,
    -0.12,
    0,
    0,
    -0.12,
    0,
    0,
    0.02,
    0,
    side * 0.95,
    -0.22,
    0,
    side * 0.55,
  ];
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
};

const createBird = (body: MeshLambertMaterial, wing: MeshLambertMaterial) => {
  const bird = new Group();
  bird.scale.setScalar(BIRD_SCALE);
  const torso = new Mesh(new SphereGeometry(0.1, 10, 8), body);
  torso.scale.set(2.4, 0.8, 0.9);
  bird.add(torso);
  const head = new Mesh(new SphereGeometry(0.07, 10, 8), body);
  head.position.set(0.22, 0.04, 0);
  bird.add(head);
  const wings: Group[] = [];
  const sides: readonly (1 | -1)[] = [1, -1];
  for (const side of sides) {
    const shoulder = new Group();
    shoulder.position.set(0.02, 0.03, side * 0.05);
    shoulder.add(new Mesh(createWingGeometry(side), wing));
    bird.add(shoulder);
    wings.push(shoulder);
  }
  return { bird, wings };
};

/**
 * A few birds gliding in loose, slow loops high above the course, flapping
 * in short bursts between glides and banking into their turns.
 */
export const createBirds = (
  center: Vector3,
  radius: number
): { group: Group; updatable: Updatable } => {
  const group = new Group();
  group.name = 'birds';
  const body = new MeshLambertMaterial({ color: '#f7f4ee' });
  const wing = new MeshLambertMaterial({ color: '#e4e0d8', side: DoubleSide });

  const flock = Array.from({ length: BIRD_COUNT }, (_, i) => {
    const { bird, wings } = createBird(body, wing);
    group.add(bird);
    return {
      bird,
      wings,
      // Each loops at its own size, height, speed and phase.
      loop: radius * (0.55 + i * 0.2),
      squash: 0.65 + i * 0.1,
      height: 3.4 + i * 0.6,
      speed: (0.16 - i * 0.025) * (i % 2 === 0 ? 1 : -1),
      phase: i * 2.1,
      flapRate: 9 + i * 1.3,
    };
  });

  return {
    group,
    updatable: {
      update: (elapsed) => {
        for (const b of flock) {
          const angle = b.phase + elapsed * b.speed;
          const x = Math.cos(angle) * b.loop;
          const z = Math.sin(angle) * b.loop * b.squash;
          b.bird.position.set(
            center.x + x,
            b.height + Math.sin(elapsed * 0.7 + b.phase) * 0.3,
            center.z + z
          );
          // Face along the path (derivative of the ellipse).
          const dx = -Math.sin(angle) * b.speed;
          const dz = Math.cos(angle) * b.squash * b.speed;
          b.bird.rotation.set(
            // Bank into the turn.
            Math.sign(b.speed) * 0.35,
            Math.atan2(-dz, dx),
            0,
            'YXZ'
          );
          // Flap for a couple of seconds, then glide with wings held up a bit.
          const flapping = Math.sin(elapsed * 0.5 + b.phase * 1.7) > 0.2;
          const beat = flapping
            ? Math.sin(elapsed * b.flapRate + b.phase) * 0.6
            : 0.12;
          b.wings.forEach((shoulder, side) => {
            shoulder.rotation.x = side === 0 ? -beat : beat;
          });
        }
      },
    },
  };
};
