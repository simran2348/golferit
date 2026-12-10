import {
  BufferGeometry,
  ConeGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SphereGeometry,
  type Material,
} from 'three';
import { isPointInPolygon } from '../../../shared/course/geometry';
import type { Vec2 } from '../../../shared/types/course';
import { VIEW_DIRECTION } from '../engine/camera';
import { SUN_DIRECTION } from '../engine/lighting';
import type { Updatable } from '../engine/types';

/** Local units to world: about a metre of wingspan, gull-sized. */
const BIRD_SCALE = 0.5;
/**
 * Course half-size at which birds are BIRD_SCALE. The camera zooms out for
 * bigger courses, so birds grow with them (up to 1.6×) to stay readable.
 */
const BIRD_SCALE_COURSE_SIZE = 8;
/** Height of the shadows: just above the putting surface. */
const SHADOW_Y = 0.015;
const TAU = Math.PI * 2;

/** Flat polygon (fan from the first point) in the XZ plane. */
const flatShape = (points: readonly [number, number][]): BufferGeometry => {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(
      points.flatMap(([x, z]) => [x, 0, z]),
      3
    )
  );
  const index: number[] = [];
  for (let i = 1; i < points.length - 1; i++) index.push(0, i, i + 1);
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
};

/** Gull wing out along +Z (side 1) or -Z (side -1). */
const createWing = (side: number) => ({
  // Broad inner wing, from the shoulder to the elbow.
  inner: flatShape([
    [0.1, 0],
    [0.07, side * 0.48],
    [-0.1, side * 0.5],
    [-0.15, 0],
  ]),
  // Long, swept-back hand, from the elbow.
  outer: flatShape([
    [0.07, 0],
    [-0.06, side * 0.5],
    [-0.13, side * 0.56],
    [-0.1, 0],
  ]),
  // Dark wingtip over the end of the hand.
  tip: flatShape([
    [-0.02, side * 0.33],
    [-0.06, side * 0.5],
    [-0.13, side * 0.56],
    [-0.09, side * 0.3],
  ]),
});

/** Geometry shared by every bird (and every bird's shadow). */
const createBirdGeometries = () => {
  const beak = new ConeGeometry(0.018, 0.085, 6);
  beak.rotateZ(-Math.PI / 2);
  return {
    torso: new SphereGeometry(0.1, 12, 8),
    head: new SphereGeometry(0.068, 10, 8),
    beak,
    tail: flatShape([
      [-0.2, -0.05],
      [-0.2, 0.05],
      [-0.36, 0.08],
      [-0.36, -0.08],
    ]),
    wings: [createWing(1), createWing(-1)],
  };
};

type BirdGeometries = ReturnType<typeof createBirdGeometries>;

type BirdMaterials = Record<'body' | 'wing' | 'tip' | 'beak', Material>;

/**
 * One bird facing +X, wings along ±Z. Each wing has a shoulder and an elbow
 * joint, so a wingbeat bends through the wing instead of hinging stiffly.
 */
const createBird = (
  geometries: BirdGeometries,
  materials: BirdMaterials,
  scale: number
) => {
  const bird = new Group();
  bird.scale.setScalar(scale);
  const torso = new Mesh(geometries.torso, materials.body);
  torso.scale.set(2.3, 0.82, 0.9);
  const head = new Mesh(geometries.head, materials.body);
  head.position.set(0.24, 0.045, 0);
  const beak = new Mesh(geometries.beak, materials.beak);
  beak.position.set(0.33, 0.035, 0);
  const tail = new Mesh(geometries.tail, materials.wing);
  tail.position.y = 0.01;
  bird.add(torso, head, beak, tail);

  const shoulders: Group[] = [];
  const elbows: Group[] = [];
  geometries.wings.forEach((wing, i) => {
    const side = i === 0 ? 1 : -1;
    const shoulder = new Group();
    shoulder.position.set(0.03, 0.035, side * 0.06);
    shoulder.add(new Mesh(wing.inner, materials.wing));
    const elbow = new Group();
    elbow.position.z = side * 0.48;
    elbow.add(new Mesh(wing.outer, materials.wing));
    const tip = new Mesh(wing.tip, materials.tip);
    tip.position.y = 0.003;
    elbow.add(tip);
    shoulder.add(elbow);
    bird.add(shoulder);
    shoulders.push(shoulder);
    elbows.push(elbow);
  });
  return { bird, shoulders, elbows };
};

type BirdRig = ReturnType<typeof createBird>;

/** Each bird's loop: how big, how high, how fast, and where it starts. */
type Flight = {
  /** Loop radius, as a fraction of the course's half-size. */
  radius: number;
  /** How much the loop is squashed front to back. */
  squash: number;
  height: number;
  /** Radians per second around the loop; the sign is the direction. */
  speed: number;
  phase: number;
  /** Wingbeats, radians per second. */
  flapRate: number;
};

/** A pair flying together, and one loner higher up going the other way. */
const FLIGHTS: readonly Flight[] = [
  {
    radius: 0.75,
    squash: 0.7,
    height: 6.5,
    speed: 0.13,
    phase: 0,
    flapRate: 13,
  },
  {
    radius: 0.8,
    squash: 0.68,
    height: 6.9,
    speed: 0.13,
    phase: -0.35,
    flapRate: 12,
  },
  {
    radius: 1,
    squash: 0.8,
    height: 8.2,
    speed: -0.09,
    phase: 2.6,
    flapRate: 11,
  },
];

/** Shadows show only when all of these offsets around them are on the island. */
const SHADOW_FOOTPRINT: readonly Vec2[] = [
  { x: 0, z: 0 },
  { x: 0.6, z: 0 },
  { x: -0.6, z: 0 },
  { x: 0, z: 0.6 },
  { x: 0, z: -0.6 },
];

/** Shoulder and elbow angles, mirrored for the left wing. */
const poseRig = (
  rig: BirdRig,
  heading: number,
  bank: number,
  shoulder: number,
  elbow: number
) => {
  rig.bird.rotation.set(bank, heading, 0, 'YXZ');
  // Positive lifts the wing: the +Z wing turns by -x, the -Z wing by +x.
  rig.shoulders.forEach((joint, i) => {
    joint.rotation.x = (i === 0 ? -1 : 1) * shoulder;
  });
  rig.elbows.forEach((joint, i) => {
    joint.rotation.x = (i === 0 ? -1 : 1) * elbow;
  });
};

/**
 * A few gulls soaring high over the course: wide, slowly drifting loops,
 * flapping as they climb and gliding as they sink, banking into turns. Their
 * faint shadows cross the island below, which is what sells the height.
 */
export const createBirds = (
  islands: readonly (readonly Vec2[])[]
): { group: Group; updatable: Updatable } => {
  const group = new Group();
  group.name = 'birds';

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of islands.flat()) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const size = Math.max(maxX - minX, maxZ - minZ) / 2;

  const scale =
    BIRD_SCALE * Math.min(Math.max(size / BIRD_SCALE_COURSE_SIZE, 1), 1.6);
  const geometries = createBirdGeometries();
  const materials: BirdMaterials = {
    body: new MeshLambertMaterial({ color: '#f8f7f3' }),
    wing: new MeshLambertMaterial({ color: '#c9ced6', side: DoubleSide }),
    tip: new MeshLambertMaterial({ color: '#2f3238', side: DoubleSide }),
    beak: new MeshLambertMaterial({ color: '#f0b429' }),
  };
  const shade = new MeshBasicMaterial({
    color: '#0d2a14',
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: DoubleSide,
  });
  const shadowMaterials: BirdMaterials = {
    body: shade,
    wing: shade,
    tip: shade,
    beak: shade,
  };

  const flock = FLIGHTS.map((flight) => {
    const body = createBird(geometries, materials, scale);
    const shadow = createBird(geometries, shadowMaterials, scale);
    // Squashed flat in world space (after the bird's own turn and bank), so
    // it's the bird's silhouette, flapping with it.
    const shadowRoot = new Group();
    shadowRoot.scale.set(1, 0.001, 1);
    shadowRoot.add(shadow.bird);
    group.add(body.bird, shadowRoot);
    return { flight, body, shadow, shadowRoot, flap: 0, heading: 0, bank: 0 };
  });

  /** Where a bird is at time t (its loop slowly breathes in and out). */
  const pathAt = (flight: Flight, t: number) => {
    const angle = flight.phase + t * flight.speed;
    const breathe = 1 + 0.22 * Math.sin(t * 0.11 + flight.phase * 3);
    const r = size * flight.radius * breathe;
    const height = flight.height + Math.sin(t * 0.23 + flight.phase) * 0.45;
    // Over the course as the game camera sees it: a high bird is drawn
    // further up the screen, so its loop is centred nearer the camera.
    const lift = height / VIEW_DIRECTION.y;
    return {
      x: centerX + Math.cos(angle) * r + VIEW_DIRECTION.x * lift,
      y: height,
      z:
        centerZ + Math.sin(angle) * r * flight.squash + VIEW_DIRECTION.z * lift,
    };
  };

  return {
    group,
    updatable: {
      update: (elapsed, delta) => {
        const dt = Math.min(delta, 0.1);
        for (const b of flock) {
          const { flight } = b;
          const now = pathAt(flight, elapsed);
          const next = pathAt(flight, elapsed + 0.1);
          b.body.bird.position.set(now.x, now.y, now.z);

          // Face along the path; bank by how fast it's turning.
          const heading = Math.atan2(-(next.z - now.z), next.x - now.x);
          let turn = heading - b.heading;
          turn -= Math.round(turn / TAU) * TAU;
          b.heading = heading;
          const turnRate = dt > 0 ? turn / dt : 0;
          const bankTarget = Math.max(-0.5, Math.min(0.5, -turnRate * 2.2));
          b.bank += (bankTarget - b.bank) * Math.min(dt * 2, 1);

          // Flap while climbing (and in the odd burst), glide otherwise.
          const climbing = next.y > now.y + 0.005;
          const burst = Math.sin(elapsed * 0.45 + flight.phase * 2.3) > 0.55;
          b.flap +=
            ((climbing || burst ? 1 : 0) - b.flap) * Math.min(dt * 2.5, 1);
          const beat = elapsed * flight.flapRate + flight.phase * 5;
          // Gliding: inner wing raised a touch, hand angled down (a gull's M).
          const glide = 1 - b.flap;
          const shoulder = 0.1 * glide + Math.sin(beat) * 0.55 * b.flap;
          const elbow = -0.12 * glide + Math.sin(beat - 0.7) * 0.45 * b.flap;
          poseRig(b.body, heading, b.bank, shoulder, elbow);

          // Shadow: down the sun's rays, shown only where it lands on the
          // island (not hanging in the sky past its edge).
          const run = now.y / SUN_DIRECTION.y;
          const sx = now.x - SUN_DIRECTION.x * run;
          const sz = now.z - SUN_DIRECTION.z * run;
          b.shadowRoot.visible = islands.some((island) =>
            SHADOW_FOOTPRINT.every((o) =>
              isPointInPolygon({ x: sx + o.x, z: sz + o.z }, island)
            )
          );
          if (b.shadowRoot.visible) {
            b.shadowRoot.position.set(sx, SHADOW_Y, sz);
            poseRig(b.shadow, heading, b.bank, shoulder, elbow);
          }
        }
      },
    },
  };
};
