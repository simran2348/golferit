import {
  AdditiveBlending,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  RepeatWrapping,
  RingGeometry,
  SRGBColorSpace,
  TorusGeometry,
  type BufferGeometry,
  type Texture,
} from 'three';
import type { PortalObstacle, Vec2 } from '../../../shared/types/course';
import type { Updatable } from '../engine/types';
import { portalColors, type PortalColors } from '../../portalColors';
import { createRandom } from './random';

/** Motes in each end's aura, and twinkles of glitter around it. */
const SPARKS = 16;
const GLITTER = 8;
/** Rings of light pulsing in (entry) or out (exit). */
const PULSES = 2;

const TAU = Math.PI * 2;

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
};

const fract = (x: number): number => x - Math.floor(x);

const canvasTexture = (
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  { color }: { color: boolean }
): CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const texture = new CanvasTexture(canvas);
  if (color) texture.colorSpace = SRGBColorSpace;
  return texture;
};

/** White, fading to nothing at the edge: tinted for glows. */
const softDotTexture = () =>
  canvasTexture(
    64,
    64,
    (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    },
    { color: true }
  );

/** Soft dark ground shadow, deepest just outside the rim. */
const shadowTexture = () =>
  canvasTexture(
    64,
    64,
    (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(0,0,0,0.9)');
      g.addColorStop(0.5, 'rgba(0,0,0,0.75)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    },
    { color: true }
  );

/** Alpha: solid at the bottom, gone at the top (for the light columns). */
const fadeUpTexture = () =>
  canvasTexture(
    4,
    64,
    (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 64);
      g.addColorStop(0, '#000');
      g.addColorStop(0.6, '#555');
      g.addColorStop(1, '#fff');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 64);
    },
    { color: false }
  );

/** Tileable streaks of light that scroll along the columns. */
const streakTexture = (seed: string) => {
  const random = createRandom(seed);
  const texture = canvasTexture(
    64,
    64,
    (ctx) => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 18; i++) {
        const x = random() * 64;
        const y = random() * 64;
        const length = 8 + random() * 24;
        const g = ctx.createLinearGradient(0, y, 0, y + length);
        const a = 0.35 + random() * 0.65;
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, `rgba(255,255,255,${a})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        const w = 1 + random() * 2.5;
        // Drawn twice so it wraps seamlessly top to bottom.
        ctx.fillRect(x, y, w, length);
        ctx.fillRect(x, y - 64, w, length);
      }
    },
    { color: true }
  );
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  return texture;
};

/** The entry: a dark hole with arms of light spiralling down into it. */
const swirlTexture = (colors: PortalColors) =>
  canvasTexture(
    128,
    128,
    (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, '#000');
      g.addColorStop(0.45, colors.core);
      g.addColorStop(1, colors.ring);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      ctx.lineCap = 'round';
      for (let arm = 0; arm < 3; arm++) {
        let previous: { x: number; y: number } | null = null;
        for (let s = 0; s <= 1; s += 0.02) {
          const radius = 62 * (1 - s) ** 0.9;
          const angle = (arm * TAU) / 3 + s * 3.4;
          const point = {
            x: 64 + Math.cos(angle) * radius,
            y: 64 + Math.sin(angle) * radius,
          };
          if (previous) {
            ctx.strokeStyle = colors.glow;
            ctx.globalAlpha = 0.8 * (1 - s) ** 1.4;
            ctx.lineWidth = 1 + 7 * (1 - s);
            ctx.beginPath();
            ctx.moveTo(previous.x, previous.y);
            ctx.lineTo(point.x, point.y);
            ctx.stroke();
          }
          previous = point;
        }
      }
      ctx.globalAlpha = 1;
    },
    { color: true }
  );

/** The exit: bright at the centre, the pair's colour at the rim. */
const exitCoreTexture = (colors: PortalColors) =>
  canvasTexture(
    128,
    128,
    (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.3, colors.glow);
      g.addColorStop(0.75, colors.ring);
      g.addColorStop(1, colors.core);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    },
    { color: true }
  );

type Kit = {
  radius: number;
  colors: PortalColors;
  glow: Color;
  /** The motes: the pair's colour, lifted a little. */
  mote: Color;
  disc: BufferGeometry;
  pulse: BufferGeometry;
  rim: BufferGeometry;
  rimMaterial: MeshStandardMaterial;
  spark: BufferGeometry;
  glitter: BufferGeometry;
  softDot: Texture;
  shadow: Texture;
  fadeUp: Texture;
};

type End = { root: Group; update: (elapsed: number, delta: number) => void };

const additive = (
  color: string,
  extra: Partial<{ map: Texture; alphaMap: Texture; opacity: number }> = {}
) =>
  new MeshBasicMaterial({
    color,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    ...extra,
  });

const flat = (
  geometry: BufferGeometry,
  material: MeshBasicMaterial,
  size: number,
  y: number,
  order: number
): Mesh => {
  const mesh = new Mesh(geometry, material);
  mesh.scale.setScalar(size);
  mesh.position.y = y;
  mesh.renderOrder = order;
  return mesh;
};

/**
 * Motes and glitter: small shapes moved every frame. Glitter adds light;
 * motes are solid, so their colour still shows against the bright grass.
 */
const createSwarm = (
  geometry: BufferGeometry,
  count: number,
  { glowing }: { glowing: boolean }
) => {
  const mesh = new InstancedMesh(
    geometry,
    glowing
      ? new MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          blending: AdditiveBlending,
          depthWrite: false,
        })
      : new MeshBasicMaterial({ color: '#ffffff' }),
    count
  );
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  // Bounds come from the moving instances; never cull the swarm.
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  const dummy = new Object3D();
  const color = new Color();
  return {
    mesh,
    set: (
      i: number,
      x: number,
      y: number,
      z: number,
      scale: number,
      tint: Color,
      brightness: number,
      stretch = 1,
      spin = 0
    ) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, spin, 0);
      dummy.scale.set(scale, scale * stretch, scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, color.copy(tint).multiplyScalar(brightness));
    },
    commit: () => {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
};

type Mote = { angle: number; phase: number; life: number };
type Twinkle = {
  angle: number;
  radius: number;
  height: number;
  rate: number;
  phase: number;
};

const motes = (random: () => number): Mote[] =>
  Array.from({ length: SPARKS }, (_, i) => ({
    angle: random() * TAU,
    phase: i / SPARKS + random() * 0.05,
    life: 1.2 + random() * 0.5,
  }));

const twinkles = (
  random: () => number,
  radius: number,
  maxHeight: number
): Twinkle[] =>
  Array.from({ length: GLITTER }, () => ({
    angle: random() * TAU,
    radius: radius * (0.7 + random() * 1.5),
    height: 0.05 + random() * maxHeight,
    rate: 2.2 + random() * 2.8,
    phase: random() * TAU,
  }));

/**
 * A see-through column of the pair's colour, solid at the ground and fading
 * upward, with streaks of light running along it (down into an entry, up
 * out of an exit).
 */
const createColumn = (
  kit: Kit,
  seed: string,
  shape: { top: number; bottom: number; height: number },
  opacity: { tint: number; streaks: number }
) => {
  const geometry = new CylinderGeometry(
    shape.top,
    shape.bottom,
    shape.height,
    28,
    1,
    true
  );
  const tint = new Mesh(
    geometry,
    new MeshBasicMaterial({
      color: kit.colors.ring,
      alphaMap: kit.fadeUp,
      transparent: true,
      opacity: opacity.tint,
      depthWrite: false,
      side: DoubleSide,
    })
  );
  const streaks = streakTexture(`${seed}-streaks`);
  streaks.repeat.set(3, 1);
  const light = additive(kit.colors.glow, {
    map: streaks,
    alphaMap: kit.fadeUp,
    opacity: opacity.streaks,
  });
  const glow = new Mesh(geometry, light);
  const root = new Group();
  root.position.y = shape.height / 2 + 0.01;
  tint.renderOrder = 4;
  glow.renderOrder = 5;
  root.add(tint, glow);
  return { root, streaks, light };
};

const rimMesh = (kit: Kit): Mesh => {
  const rim = new Mesh(kit.rim, kit.rimMaterial);
  rim.position.y = 0.04;
  rim.castShadow = true;
  rim.receiveShadow = true;
  return rim;
};

/**
 * Glitter twinkling around an end, slowly circling it (the same way as the
 * swirl at the entry, gently the other way at the exit).
 */
const updateGlitter = (
  swarm: ReturnType<typeof createSwarm>,
  sparkles: readonly Twinkle[],
  kit: Kit,
  elapsed: number,
  orbit: number
) => {
  sparkles.forEach((s, i) => {
    const flash = Math.max(0, Math.sin(elapsed * s.rate + s.phase)) ** 8;
    const angle = s.angle + elapsed * orbit;
    swarm.set(
      i,
      Math.cos(angle) * s.radius,
      s.height,
      Math.sin(angle) * s.radius,
      0.05 * flash,
      kit.glow,
      0.5 + flash,
      2.4,
      elapsed * 2 + i
    );
  });
};

/**
 * The entry draws everything in: motes spiral down into a turning dark
 * swirl, rings of light close in on the rim, and a funnel of streaks pours
 * down into it.
 */
const createEntry = (at: Vec2, kit: Kit, seed: string): End => {
  const random = createRandom(seed);
  const r = kit.radius;
  const root = new Group();
  root.name = 'portal-entry';
  root.position.set(at.x, 0, at.z);

  const shadow = flat(
    kit.disc,
    new MeshBasicMaterial({
      color: '#000000',
      map: kit.shadow,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
    }),
    r * 3.1,
    0.004,
    1
  );
  const haloMaterial = additive(kit.colors.ring, {
    map: kit.softDot,
    opacity: 0.3,
  });
  const halo = flat(kit.disc, haloMaterial, r * 2.1, 0.005, 2);
  const swirl = new Mesh(
    kit.disc,
    new MeshBasicMaterial({ map: swirlTexture(kit.colors) })
  );
  swirl.scale.setScalar(r);
  swirl.position.y = 0.007;

  const funnel = createColumn(
    kit,
    seed,
    { top: r * 1.6, bottom: r * 1.02, height: 0.32 },
    { tint: 0.3, streaks: 0.8 }
  );
  const { streaks } = funnel;

  const pulses = Array.from({ length: PULSES }, () =>
    flat(kit.pulse, additive(kit.colors.ring, { opacity: 0 }), r, 0.012, 3)
  );
  const sparks = createSwarm(kit.spark, SPARKS, { glowing: false });
  const glitter = createSwarm(kit.glitter, GLITTER, { glowing: true });
  const drift = motes(random);
  const sparkles = twinkles(random, r, 0.3);
  const offset = random() * 10;

  root.add(
    shadow,
    halo,
    swirl,
    rimMesh(kit),
    funnel.root,
    ...pulses,
    sparks.mesh,
    glitter.mesh
  );

  return {
    root,
    update: (time, delta) => {
      const elapsed = time + offset;
      swirl.rotation.y = elapsed * 2.2;
      haloMaterial.opacity = 0.26 + 0.1 * Math.sin(elapsed * 2.6);
      streaks.offset.y += delta * 0.9;
      streaks.offset.x += delta * 0.35;

      pulses.forEach((pulse, k) => {
        const t = fract(elapsed / 1.5 + k / PULSES);
        pulse.scale.setScalar(r * (2.2 - 1.15 * t));
        if (pulse.material instanceof MeshBasicMaterial) {
          pulse.material.opacity = Math.sin(Math.PI * t) * 0.55;
        }
      });

      drift.forEach((m, i) => {
        const t = fract(elapsed / m.life + m.phase);
        const radius = r * 1.9 * (1 - t) ** 0.9 + r * 0.05;
        const angle = m.angle - t * 3.4;
        const fade = smoothstep(0, 0.15, t) * (1 - smoothstep(0.82, 1, t));
        sparks.set(
          i,
          Math.cos(angle) * radius,
          0.03 + 0.34 * (1 - t) ** 1.6,
          Math.sin(angle) * radius,
          0.026 * (0.5 + 0.7 * (1 - t)) * fade,
          kit.mote,
          1
        );
      });
      sparks.commit();
      updateGlitter(glitter, sparkles, kit, elapsed, -0.7);
      glitter.commit();
    },
  };
};

/**
 * The exit pushes everything out: a bright core, motes fountaining up and
 * away, rings of light spreading from the rim and a column of rising light.
 */
const createExit = (at: Vec2, kit: Kit, seed: string): End => {
  const random = createRandom(seed);
  const r = kit.radius;
  const root = new Group();
  root.name = 'portal-exit';
  root.position.set(at.x, 0, at.z);

  const shadow = flat(
    kit.disc,
    new MeshBasicMaterial({
      color: '#000000',
      map: kit.shadow,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    }),
    r * 3,
    0.004,
    1
  );
  const haloMaterial = additive(kit.colors.ring, {
    map: kit.softDot,
    opacity: 0.5,
  });
  const halo = flat(kit.disc, haloMaterial, r * 2.4, 0.005, 2);
  const coreMaterial = new MeshBasicMaterial({
    map: exitCoreTexture(kit.colors),
  });
  const core = new Mesh(kit.disc, coreMaterial);
  core.scale.setScalar(r);
  core.position.y = 0.007;

  const column = createColumn(
    kit,
    seed,
    { top: r * 0.8, bottom: r * 1.02, height: 0.8 },
    { tint: 0.4, streaks: 0.9 }
  );
  const { streaks, light: columnMaterial } = column;

  const pulses = Array.from({ length: PULSES }, () =>
    flat(kit.pulse, additive(kit.colors.ring, { opacity: 0 }), r, 0.012, 3)
  );
  const sparks = createSwarm(kit.spark, SPARKS, { glowing: false });
  const glitter = createSwarm(kit.glitter, GLITTER, { glowing: true });
  const drift = motes(random);
  const sparkles = twinkles(random, r, 0.5);
  const offset = random() * 10;

  root.add(
    shadow,
    halo,
    core,
    rimMesh(kit),
    column.root,
    ...pulses,
    sparks.mesh,
    glitter.mesh
  );

  return {
    root,
    update: (time, delta) => {
      const elapsed = time + offset;
      const beat = Math.sin(elapsed * 3.2);
      coreMaterial.color.setScalar(0.85 + 0.15 * beat);
      haloMaterial.opacity = 0.45 + 0.15 * beat;
      columnMaterial.opacity = 0.8 + 0.15 * beat;
      streaks.offset.y -= delta * 0.8;
      streaks.offset.x -= delta * 0.12;

      pulses.forEach((pulse, k) => {
        const t = fract(elapsed / 1.4 + k / PULSES);
        pulse.scale.setScalar(r * (1.1 + 1.2 * t));
        if (pulse.material instanceof MeshBasicMaterial) {
          pulse.material.opacity = (1 - t) ** 1.5 * 0.7;
        }
      });

      drift.forEach((m, i) => {
        const t = fract(elapsed / m.life + m.phase);
        const radius = r * 0.15 + r * 1.4 * t ** 0.7;
        const angle = m.angle + t * 1.2;
        const fade = Math.min(t / 0.1, 1) * (1 - smoothstep(0.6, 1, t));
        sparks.set(
          i,
          Math.cos(angle) * radius,
          0.04 + 0.62 * t - 0.15 * t * t,
          Math.sin(angle) * radius,
          0.03 * (1 - 0.4 * t) * fade,
          kit.mote,
          1
        );
      });
      sparks.commit();
      updateGlitter(glitter, sparkles, kit, elapsed, 0.35);
      glitter.commit();
    },
  };
};

/**
 * One teleporter pair, in its colour. The ball goes in at the entry and comes
 * out of the exit; old two-way pairs show an exit's light at both ends.
 */
export const createPortal = (
  portal: PortalObstacle
): { group: Group; updatable: Updatable } => {
  const group = new Group();
  group.name = portal.id;
  const colors = portalColors(portal.pair);

  const disc = new CircleGeometry(1, 40);
  disc.rotateX(-Math.PI / 2);
  const pulse = new RingGeometry(0.88, 1, 40);
  pulse.rotateX(-Math.PI / 2);
  const rim = new TorusGeometry(portal.radius + 0.04, 0.05, 8, 32);
  rim.rotateX(Math.PI / 2);
  const glitter = new OctahedronGeometry(1, 0);
  glitter.scale(0.35, 1, 0.35);

  const kit: Kit = {
    radius: portal.radius,
    colors,
    glow: new Color(colors.glow),
    mote: new Color(colors.ring).lerp(new Color('#ffffff'), 0.3),
    disc,
    pulse,
    rim,
    rimMaterial: new MeshStandardMaterial({
      color: colors.ring,
      emissive: colors.ring,
      emissiveIntensity: 0.6,
      roughness: 0.4,
    }),
    spark: new IcosahedronGeometry(1, 0),
    glitter,
    softDot: softDotTexture(),
    shadow: shadowTexture(),
    fadeUp: fadeUpTexture(),
  };

  const ends = [
    portal.twoWay
      ? createExit(portal.entry, kit, `${portal.id}-a`)
      : createEntry(portal.entry, kit, `${portal.id}-in`),
    createExit(portal.exit, kit, `${portal.id}-out`),
  ];
  for (const end of ends) {
    group.add(end.root);
    // Settle every mote before the first frame (and for still snapshots).
    end.update(0, 0);
  }

  return {
    group,
    updatable: {
      update: (elapsed, delta) => {
        kit.rimMaterial.emissiveIntensity = 0.55 + 0.25 * Math.sin(elapsed * 3);
        for (const end of ends) end.update(elapsed, delta);
      },
    },
  };
};
