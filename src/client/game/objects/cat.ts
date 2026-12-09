import {
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import type { Vec2 } from '../../../shared/types/course';
import type { Updatable } from '../engine/types';

const COLORS: Readonly<
  Record<
    | 'fur'
    | 'stripe'
    | 'white'
    | 'dark'
    | 'eye'
    | 'nose'
    | 'innerEar'
    | 'yarn'
    | 'yarnStrand',
    string
  >
> = {
  fur: '#f0913f',
  stripe: '#cf6c22',
  white: '#fff6ec',
  dark: '#231a12',
  eye: '#a6d63a',
  nose: '#f2879b',
  innerEar: '#f6aab8',
  yarn: '#e8508a',
  yarnStrand: '#c93a72',
};

const YARN_RADIUS = 0.07;
const PAW_RADIUS = 0.024;
const TAIL_SEGMENTS = 6;
const TAIL_SEGMENT_LENGTH = 0.045;
/** Larger than life so it reads at the default (zoomed-out) game camera. */
export const CAT_SCALE = 1.5;

/** Smooth sphere, optionally squashed into an ellipsoid. */
const blob = (
  radius: number,
  material: Material,
  [x, y, z]: readonly [number, number, number],
  [sx, sy, sz]: readonly [number, number, number] = [1, 1, 1],
  segments = 14
): Mesh => {
  const mesh = new Mesh(
    new SphereGeometry(radius, segments, Math.ceil(segments * 0.75)),
    material
  );
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  return mesh;
};

const part = (
  geometry: BufferGeometry,
  material: Material,
  x: number,
  y: number,
  z: number
): Mesh => {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
};

/**
 * Ginger tabby (about two golf balls long) modelled from smooth, overlapping
 * ellipsoids: deep chest, tucked waist, round haunches, cheeky face.
 * Local frame: faces +X, feet at y = 0.
 */
const buildCat = () => {
  const fur = new MeshLambertMaterial({ color: COLORS.fur });
  const stripe = new MeshLambertMaterial({ color: COLORS.stripe });
  const white = new MeshLambertMaterial({ color: COLORS.white });
  const dark = new MeshLambertMaterial({ color: COLORS.dark });
  const eye = new MeshLambertMaterial({
    color: COLORS.eye,
    emissive: COLORS.eye,
    emissiveIntensity: 0.25,
  });
  const nose = new MeshLambertMaterial({ color: COLORS.nose });
  const innerEar = new MeshLambertMaterial({ color: COLORS.innerEar });

  const cat = new Group();
  cat.name = 'cat';

  // Body leans slightly; the pounce animation tilts this group.
  const body = new Group();
  body.position.y = 0.17;
  cat.add(body);

  // Torso: long ellipsoid, with a fuller chest in front and haunches behind.
  body.add(blob(0.1, fur, [0, 0, 0], [1.6, 0.74, 0.7]));
  body.add(blob(0.075, fur, [0.085, 0.006, 0], [1.05, 1.05, 1]));
  body.add(blob(0.07, fur, [-0.095, 0.01, 0], [1.1, 1, 1.05]));
  // White bib and belly.
  body.add(blob(0.06, white, [0.12, -0.02, 0], [0.9, 1.05, 0.95]));
  body.add(blob(0.08, white, [0.01, -0.032, 0], [1.5, 0.5, 0.75]));
  // Tabby markings: saddle patches whose tops just break through the back.
  for (const x of [0.05, 0.005, -0.04, -0.085]) {
    const along = Math.sqrt(1 - (x / 0.16) ** 2);
    body.add(
      blob(0.1, stripe, [x, 0.074 * along - 0.04, 0], [0.11, 0.43, 0.52])
    );
  }
  // Neck, so the head flows out of the shoulders.
  body.add(blob(0.055, fur, [0.15, 0.045, 0], [1, 1.1, 0.95]));

  const head = new Group();
  head.position.set(0.195, 0.085, 0);
  body.add(head);
  head.add(blob(0.075, fur, [0, 0, 0], [0.95, 0.86, 1]));
  // Cheek ruffs and forehead stripes.
  for (const side of [-1, 1]) {
    head.add(blob(0.04, fur, [0.02, -0.03, side * 0.045], [1, 0.85, 1]));
  }
  head.add(blob(0.076, stripe, [-0.004, 0.004, 0], [0.92, 0.86, 0.22]));
  // Muzzle: two whisker pads and a chin.
  for (const side of [-1, 1]) {
    head.add(blob(0.024, white, [0.064, -0.028, side * 0.017]));
  }
  head.add(blob(0.02, white, [0.055, -0.048, 0], [1, 0.8, 1]));
  head.add(blob(0.011, nose, [0.087, -0.011, 0], [0.9, 0.75, 1.3], 10));
  // Almond eyes with slit pupils.
  for (const side of [-1, 1]) {
    head.add(
      blob(0.017, eye, [0.058, 0.014, side * 0.033], [0.55, 0.85, 1], 10)
    );
    head.add(
      blob(0.017, dark, [0.064, 0.014, side * 0.033], [0.4, 0.78, 0.35], 10)
    );
  }
  // Ears: thin pointed cones with pink insides, tilted outwards.
  const earGeometry = new ConeGeometry(0.036, 0.07, 12);
  const innerEarGeometry = new ConeGeometry(0.024, 0.05, 12);
  for (const side of [-1, 1]) {
    const ear = new Group();
    ear.position.set(-0.008, 0.052, side * 0.042);
    ear.rotation.set(side * -0.35, 0, -0.12);
    ear.scale.set(0.55, 1, 1);
    ear.add(part(earGeometry, fur, 0, 0.03, 0));
    ear.add(part(innerEarGeometry, innerEar, 0.016, 0.025, 0));
    head.add(ear);
  }
  // Whiskers.
  const whiskerGeometry = new CylinderGeometry(0.0018, 0.0012, 0.085, 3);
  whiskerGeometry.rotateX(Math.PI / 2);
  whiskerGeometry.translate(0, 0, 0.0425);
  for (const side of [-1, 1]) {
    for (const tilt of [-0.18, 0.02, 0.22]) {
      const whisker = new Mesh(whiskerGeometry, white);
      whisker.position.set(0.07, -0.028, side * 0.03);
      whisker.rotation.set(tilt, side === 1 ? -0.25 : Math.PI + 0.25, 0);
      head.add(whisker);
    }
  }

  // Legs swing from the hips: tapered, with round paws; thighs at the back.
  const legGeometry = new CylinderGeometry(0.025, 0.018, 0.12, 12);
  legGeometry.translate(0, -0.06, 0);
  const legs: Group[] = [];
  const hips: [number, number][] = [
    [0.1, 0.043],
    [0.1, -0.043],
    [-0.1, 0.048],
    [-0.1, -0.048],
  ];
  for (const [x, z] of hips) {
    const front = x > 0;
    const hip = new Group();
    hip.position.set(x, -0.03, z);
    hip.add(part(legGeometry, fur, 0, 0, 0));
    if (!front) hip.add(blob(0.038, fur, [-0.004, 0.02, 0], [1.1, 1.25, 0.7]));
    // White socks.
    hip.add(
      blob(
        PAW_RADIUS,
        front ? white : fur,
        [0.006, -0.124, 0],
        [1.4, 0.65, 1.1],
        10
      )
    );
    body.add(hip);
    legs.push(hip);
  }

  // Tail: a chain of short tapered segments with rounded joints, so a curl
  // spread across them bends in a smooth arc instead of one sharp kink.
  const tailBase = new Group();
  tailBase.position.set(-0.155, 0.025, 0);
  tailBase.rotation.z = 0.7;
  body.add(tailBase);
  const tailJoints: Group[] = [];
  let parent = tailBase;
  for (let i = 0; i < TAIL_SEGMENTS; i++) {
    const from = 0.023 - (0.012 * i) / TAIL_SEGMENTS;
    const to = 0.023 - (0.012 * (i + 1)) / TAIL_SEGMENTS;
    const material = i >= TAIL_SEGMENTS - 2 ? stripe : fur;
    const geometry = new CylinderGeometry(to, from, TAIL_SEGMENT_LENGTH, 10);
    geometry.translate(0, TAIL_SEGMENT_LENGTH / 2, 0);
    const joint = new Group();
    if (i > 0) joint.position.y = TAIL_SEGMENT_LENGTH;
    joint.add(blob(from, material, [0, 0, 0], [1, 1, 1], 10));
    joint.add(part(geometry, material, 0, 0, 0));
    parent.add(joint);
    if (i > 0) tailJoints.push(joint);
    parent = joint;
  }
  parent.add(blob(0.011, stripe, [0, TAIL_SEGMENT_LENGTH, 0], [1, 1.3, 1], 10));

  // Bottom of each paw, for keeping the feet on the ground.
  const paws = legs.map((leg) => leg.children[leg.children.length - 1]!);

  return { cat, body, head, legs, paws, tailBase, tailJoints };
};

/** Where the cat may roam: a ring around the islet's tree. */
export type CatArea = {
  /** The tree (or the islet's centre). */
  center: Vec2;
  /** Stay outside this (the foliage hangs too low to walk under). */
  inner: number;
  /** And inside this (the islet's edge). */
  outer: number;
};

type CatState = 'watch' | 'stalk' | 'crouch' | 'pounce' | 'chase' | 'groom';

/** Speeds, in islet units per second. */
const TROT = 0.75;
const CREEP = 0.22;
const GALLOP = 1.6;
const POUNCE_TIME = 0.42;
/**
 * The cat's footprint for yarn collisions, in islet units: a capsule along
 * its spine from the rump to the chin, wide enough for the legs, plus the
 * yarn's own radius. The yarn is never allowed inside it.
 */
const BODY_REAR = -0.15;
const BODY_FRONT = 0.2;
const BODY_REACH = 0.22;
/** Yarn this far from the cat's centre is right under its chin. */
const NOSE_TO_YARN = 0.45;
/** Yarn slows by this factor each second, and stops below YARN_REST. */
const YARN_FRICTION = 1.1;
const YARN_REST = 0.04;
/** Longest step simulated at once (a background tab can hand us seconds). */
const MAX_STEP = 0.05;

const TAU = Math.PI * 2;
const wrap = (angle: number) =>
  ((((angle + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

/** Small seeded generator: the same islet always plays the same way. */
const createRandom = (seed: number) => {
  let state = seed >>> 0;
  return (min = 0, max = 1) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const unit = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return min + unit * (max - min);
  };
};

/** Pose values eased towards their targets each frame. */
type Pose = {
  bodyY: number;
  bodyPitch: number;
  headPitch: number;
  headTurn: number;
  tailLift: number;
  frontLegs: number;
  backLegs: number;
};

const POSE_KEYS: readonly (keyof Pose)[] = [
  'bodyY',
  'bodyPitch',
  'headPitch',
  'headTurn',
  'tailLift',
  'frontLegs',
  'backLegs',
];

/**
 * A ginger cat that lives on the first floating islet with a ball of yarn.
 * It watches the yarn, stalks it (trotting, then creeping low), crouches and
 * wiggles, pounces and bats it off in a new direction, gallops after it, and
 * now and then sits down to groom. It steers around the tree, speeds up and
 * slows down, and turns at a limited rate, so it never just circles.
 */
export const createCat = (
  area: CatArea
): { group: Group; updatable: Updatable } => {
  const group = new Group();
  group.name = 'cat-and-yarn';
  const { cat, body, head, legs, paws, tailBase, tailJoints } = buildCat();

  const yarn = part(
    new SphereGeometry(YARN_RADIUS, 18, 14),
    new MeshLambertMaterial({ color: COLORS.yarn }),
    0,
    YARN_RADIUS,
    0
  );
  // Wound strands criss-crossing the ball (they roll with it).
  const strand = new MeshLambertMaterial({ color: COLORS.yarnStrand });
  const strandGeometry = new TorusGeometry(YARN_RADIUS * 0.99, 0.0045, 5, 28);
  for (const [x, y, z] of [
    [0, 0, 0],
    [Math.PI / 2, 0.5, 0],
    [0.9, 0, Math.PI / 2],
    [-0.6, 1.2, 0.4],
  ] satisfies [number, number, number][]) {
    const loop = new Mesh(strandGeometry, strand);
    loop.rotation.set(x, y, z);
    yarn.add(loop);
  }
  cat.scale.setScalar(CAT_SCALE);
  yarn.scale.setScalar(CAT_SCALE);
  const yarnSize = YARN_RADIUS * CAT_SCALE;
  yarn.position.y = yarnSize;
  group.add(cat, yarn);

  const random = createRandom(
    Math.round((area.center.x * 31 + area.center.z * 17) * 1000)
  );
  const { center, inner, outer } = area;
  const middle = (inner + outer) / 2;
  const onRing = (angle: number, radius = middle) => ({
    x: center.x + Math.cos(angle) * radius,
    z: center.z + Math.sin(angle) * radius,
  });

  /** Push a point back onto the ring; returns the outward normal if it hit. */
  const keepOnRing = (
    point: { x: number; z: number },
    margin: number
  ): Vec2 | null => {
    const dx = point.x - center.x;
    const dz = point.z - center.z;
    const r = Math.hypot(dx, dz) || 1e-6;
    const nx = dx / r;
    const nz = dz / r;
    const target = clamp(r, inner + margin, outer - margin);
    if (target === r) return null;
    point.x = center.x + nx * target;
    point.z = center.z + nz * target;
    return { x: nx, z: nz };
  };

  // Cat: position, heading (radians, 0 = +x, towards +z positive) and speed.
  const start = onRing(0);
  const me = { x: start.x, z: start.z, heading: Math.PI / 2, speed: 0 };
  const ball = { ...onRing(0.7, middle + 0.1), vx: 0, vz: 0 };

  let state: CatState = 'watch';
  let stateTime = 0;
  let stateLength = 1.5;
  let gait = 0;
  let clock = 0;
  let pounceFrom = { x: 0, z: 0 };
  let pounceDistance = 0;
  const pose: Pose = {
    bodyY: 0.15,
    bodyPitch: 0.45,
    headPitch: -0.4,
    headTurn: 0,
    tailLift: 0.2,
    frontLegs: -0.45,
    backLegs: 1,
  };

  const enter = (next: CatState, length: number) => {
    state = next;
    stateTime = 0;
    stateLength = length;
  };

  const yarnMoving = () => Math.hypot(ball.vx, ball.vz) > YARN_REST;

  /**
   * Send the yarn off: mostly across or back the way the cat came, so the
   * chase changes direction instead of going round and round.
   */
  const bat = (strength: number) => {
    const side = random() < 0.5 ? -1 : 1;
    const direction = me.heading + side * random(0.5, 2.4);
    ball.vx = Math.cos(direction) * strength;
    ball.vz = Math.sin(direction) * strength;
  };
  const toYarn = () => {
    const dx = ball.x - me.x;
    const dz = ball.z - me.z;
    return { distance: Math.hypot(dx, dz), angle: Math.atan2(dz, dx) };
  };

  /**
   * Direction to walk to reach `goal`: straight, unless the tree is in the
   * way, then along the ring the short way round.
   */
  const steerTowards = (goal: Vec2): number => {
    const meAngle = Math.atan2(me.z - center.z, me.x - center.x);
    const goalAngle = Math.atan2(goal.z - center.z, goal.x - center.x);
    const around = wrap(goalAngle - meAngle);
    if (Math.abs(around) > 0.9) {
      const waypoint = onRing(meAngle + Math.sign(around) * 0.8);
      return Math.atan2(waypoint.z - me.z, waypoint.x - me.x);
    }
    return Math.atan2(goal.z - me.z, goal.x - me.x);
  };

  /** Turn (at a limited rate) and accelerate towards a heading and speed. */
  const drive = (heading: number, speed: number, dt: number) => {
    const turn = wrap(heading - me.heading);
    // Slower cats turn faster; nobody turns on the spot at a gallop.
    const rate = 2.2 + 3.5 * (1 - Math.min(me.speed / GALLOP, 1));
    me.heading = wrap(me.heading + clamp(turn, -rate * dt, rate * dt));
    // Ease off while turning hard.
    const wanted = speed * Math.max(0.2, Math.cos(turn));
    const accel = wanted > me.speed ? 2.5 : 4;
    me.speed += clamp(wanted - me.speed, -accel * dt, accel * dt);
    me.x += Math.cos(me.heading) * me.speed * dt;
    me.z += Math.sin(me.heading) * me.speed * dt;
    keepOnRing(me, 0);
  };

  const think = (dt: number) => {
    stateTime += dt;
    const { distance, angle } = toYarn();
    const facing = Math.abs(wrap(angle - me.heading));

    switch (state) {
      case 'watch':
      case 'groom':
        drive(me.heading, 0, dt);
        if (stateTime > stateLength) {
          if (yarnMoving()) enter('chase', 8);
          else if (distance < NOSE_TO_YARN + 0.1) {
            // Right in front of it: a quick swat from where it sits.
            bat(random(1.6, 2.6));
            enter('chase', 8);
          } else enter('stalk', random(5, 8));
        }
        break;
      case 'stalk': {
        // Trot up, creep the last stretch, then crouch facing it.
        drive(steerTowards(ball), distance < 0.95 ? CREEP : TROT, dt);
        if (
          distance < 0.85 &&
          distance > NOSE_TO_YARN + 0.05 &&
          facing < 0.35
        ) {
          enter('crouch', random(0.5, 1.1));
        } else if (distance <= NOSE_TO_YARN + 0.05) {
          enter('watch', random(0.2, 0.5));
        } else if (yarnMoving()) enter('chase', 8);
        else if (stateTime > stateLength) enter('watch', random(1, 2));
        break;
      }
      case 'chase':
        drive(steerTowards(ball), distance > 0.7 ? GALLOP : CREEP, dt);
        if (!yarnMoving() && distance < 0.95) {
          if (distance > NOSE_TO_YARN + 0.05 && facing < 0.5)
            enter('crouch', random(0.4, 0.9));
          else enter('watch', random(0.2, 0.6));
        } else if (stateTime > stateLength) enter('watch', random(1, 2));
        break;
      case 'crouch':
        // Line up on the yarn without moving forward.
        me.speed = 0;
        me.heading = wrap(
          me.heading + clamp(wrap(angle - me.heading), -3 * dt, 3 * dt)
        );
        if (stateTime > stateLength) {
          pounceFrom = { x: me.x, z: me.z };
          // Land with the yarn just under the chin, not under the belly.
          pounceDistance = clamp(distance - NOSE_TO_YARN, 0.1, 0.6);
          enter('pounce', POUNCE_TIME);
        }
        break;
      case 'pounce': {
        const u = Math.min(stateTime / POUNCE_TIME, 1);
        me.speed = pounceDistance / POUNCE_TIME;
        me.x = pounceFrom.x + Math.cos(me.heading) * pounceDistance * u;
        me.z = pounceFrom.z + Math.sin(me.heading) * pounceDistance * u;
        keepOnRing(me, 0);
        if (u >= 1) {
          if (toYarn().distance < NOSE_TO_YARN + 0.12) bat(random(2, 3.2));
          me.speed = 0.3;
          if (random() < 0.15) enter('groom', random(2, 3.2));
          else enter('watch', random(0.2, 0.6));
        }
        break;
      }
    }
  };

  /**
   * Keep the yarn out of the cat. Walking into it shoves it along (a dribble
   * when galloping); if it's pinned against the tree or the edge, the cat is
   * the one that gives way.
   */
  const separateFromCat = () => {
    const fx = Math.cos(me.heading);
    const fz = Math.sin(me.heading);
    const along = clamp(
      (ball.x - me.x) * fx + (ball.z - me.z) * fz,
      BODY_REAR,
      BODY_FRONT
    );
    const spineX = me.x + fx * along;
    const spineZ = me.z + fz * along;
    let dx = ball.x - spineX;
    let dz = ball.z - spineZ;
    let gap = Math.hypot(dx, dz);
    if (gap >= BODY_REACH) return;
    if (gap < 1e-6) {
      dx = fx;
      dz = fz;
      gap = 1;
    }
    const nx = dx / gap;
    const nz = dz / gap;
    const wantedX = spineX + nx * BODY_REACH;
    const wantedZ = spineZ + nz * BODY_REACH;
    ball.x = wantedX;
    ball.z = wantedZ;
    keepOnRing(ball, 0.02);
    // Pinned: move the cat back by whatever the yarn couldn't.
    me.x -= wantedX - ball.x;
    me.z -= wantedZ - ball.z;
    // Bounce off the moving cat (relative velocity along the contact normal).
    const closing =
      (ball.vx - fx * me.speed) * nx + (ball.vz - fz * me.speed) * nz;
    if (closing < 0) {
      ball.vx -= 1.5 * closing * nx;
      ball.vz -= 1.5 * closing * nz;
    }
  };

  /** Yarn rolls, slows, and bounces off the tree and the islet's edge. */
  const rollYarn = (dt: number) => {
    ball.x += ball.vx * dt;
    ball.z += ball.vz * dt;
    const normal = keepOnRing(ball, 0.02);
    if (normal) {
      const along = ball.vx * normal.x + ball.vz * normal.z;
      ball.vx -= 1.7 * along * normal.x;
      ball.vz -= 1.7 * along * normal.z;
    }
    separateFromCat();
    const slow = Math.exp(-YARN_FRICTION * dt);
    ball.vx *= slow;
    ball.vz *= slow;
    const speed = Math.hypot(ball.vx, ball.vz);
    if (speed < YARN_REST) {
      ball.vx = 0;
      ball.vz = 0;
    } else {
      // Roll: spin about the horizontal axis across its path.
      rollAxis.set(ball.vz / speed, 0, -ball.vx / speed);
      rollStep.setFromAxisAngle(rollAxis, (speed * dt) / yarnSize);
      yarn.quaternion.premultiply(rollStep);
    }
    yarn.position.x = ball.x;
    yarn.position.z = ball.z;
  };
  const rollAxis = new Vector3();
  const rollStep = new Quaternion();
  const pawPoint = new Vector3();

  /** Where each pose value is heading this frame. */
  const targetPose = (): Pose => {
    const sitting = state === 'watch' || state === 'groom';
    const look = clamp(wrap(toYarn().angle - me.heading), -0.9, 0.9);
    if (sitting) {
      return {
        bodyY: 0.15,
        bodyPitch: 0.45,
        headPitch: state === 'groom' ? -1 : -0.4,
        headTurn: state === 'groom' ? 0.35 : look,
        tailLift: 0.15,
        frontLegs: -0.45,
        backLegs: 1.1,
      };
    }
    if (state === 'crouch') {
      return {
        bodyY: 0.1,
        bodyPitch: -0.1,
        headPitch: 0.25,
        headTurn: 0,
        tailLift: 0.25,
        frontLegs: -0.5,
        backLegs: 0.7,
      };
    }
    const creeping = me.speed < 0.4;
    return {
      bodyY: creeping ? 0.13 : 0.17,
      bodyPitch: 0,
      headPitch: creeping ? 0.12 : 0,
      headTurn: state === 'pounce' ? 0 : look * 0.4,
      tailLift: me.speed > 1.1 ? 1 : creeping ? 0.3 : 0.7,
      frontLegs: 0,
      backLegs: 0,
    };
  };

  const animate = (dt: number, snap: boolean) => {
    const target = targetPose();
    const ease = snap ? 1 : Math.min(dt * 9, 1);
    for (const key of POSE_KEYS) {
      pose[key] += (target[key] - pose[key]) * ease;
    }

    cat.position.x = me.x;
    cat.position.z = me.z;
    // The model faces +x; three.js yaws +x towards -z.
    cat.rotation.y = -me.heading;

    // Gait: legs cycle with distance covered. Diagonal pairs at a trot,
    // front and back pairs together at a gallop (with a rocking body).
    gait += me.speed * dt * 13;
    const galloping = me.speed > 1.1;
    const swing = Math.sin(gait) * Math.min(me.speed * 0.9, 0.75);
    const rock = galloping ? Math.sin(gait) * 0.12 : 0;

    let leap = 0;
    let stretch = 0;
    if (state === 'pounce') {
      const u = Math.min(stateTime / POUNCE_TIME, 1);
      leap = Math.sin(u * Math.PI);
      stretch = leap;
    }
    cat.position.y = leap * 0.17 * CAT_SCALE;

    body.position.y =
      pose.bodyY + (galloping ? Math.abs(Math.sin(gait)) * 0.02 : 0);
    body.rotation.z = pose.bodyPitch + rock + stretch * 0.3;
    // The butt wiggle before a pounce.
    body.rotation.x = state === 'crouch' ? Math.sin(clock * 24) * 0.1 : 0;
    head.rotation.z =
      pose.headPitch -
      rock * 0.5 +
      (state === 'groom' ? Math.sin(clock * 9) * 0.12 : 0);
    head.rotation.y = -pose.headTurn;

    legs.forEach((leg, i) => {
      const front = i < 2;
      const diagonal = i === 0 || i === 3 ? 1 : -1;
      const stride = galloping ? (front ? swing : -swing) : swing * diagonal;
      let angle = (front ? pose.frontLegs : pose.backLegs) + stride;
      angle += stretch * (front ? -0.9 : 0.9);
      // Grooming: one front paw up to the mouth, licked in little strokes.
      if (state === 'groom' && i === 0) {
        angle = 1.5 + Math.sin(clock * 9) * 0.15;
      }
      leg.rotation.z = angle;
    });

    // Tail: high at a gallop, low and still when creeping, flicking when
    // watching, thrashing when about to pounce.
    tailBase.rotation.z = 0.25 + pose.tailLift * 0.75;
    tailBase.rotation.x =
      state === 'crouch'
        ? Math.sin(clock * 18) * 0.5
        : state === 'watch'
          ? Math.sin(clock * 2.2) * 0.35
          : Math.sin(clock * 3) * 0.2 * pose.tailLift;
    // The curl travels down the tail a little late, like a whip.
    tailJoints.forEach((joint, i) => {
      const lag = (i + 1) * 0.35;
      joint.rotation.z =
        (-0.75 + Math.sin(clock * 3 + 1 - lag) * 0.35) / tailJoints.length;
      joint.rotation.x = tailBase.rotation.x * 0.25 * Math.cos(lag);
    });

    // Plant the feet: the lowest paw rests on the ground (not mid-leap).
    if (state !== 'pounce') {
      cat.updateMatrixWorld(true);
      let lowest = Infinity;
      for (const paw of paws) {
        pawPoint.set(0, -PAW_RADIUS, 0).applyMatrix4(paw.matrixWorld);
        group.worldToLocal(pawPoint);
        lowest = Math.min(lowest, pawPoint.y);
      }
      body.position.y -= lowest / CAT_SCALE;
    }
  };

  const update = (_elapsed: number, delta: number) => {
    let remaining = Math.min(delta, 0.5);
    while (remaining > 0) {
      const dt = Math.min(remaining, MAX_STEP);
      remaining -= dt;
      clock += dt;
      think(dt);
      rollYarn(dt);
    }
    animate(Math.min(delta, MAX_STEP), delta === 0);
  };

  update(0, 0);
  return { group, updatable: { update } };
};
