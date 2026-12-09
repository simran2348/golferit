import { NeutralToneMapping, PCFShadowMap, Scene, WebGLRenderer } from 'three';
import type { CourseDefinition } from '../../../shared/types/course';
import { createCourseScene } from '../objects/course';
import { createMaterials } from '../objects/materials';
import { CameraRig } from './camera';
import { disposeObject3D, disposeRenderer } from './dispose';
import { createLighting } from './lighting';

const MAX_PIXEL_RATIO = 3;
/** Rendered sharper than shown: the picture is cropped to the island, then scaled up. */
const OVERSAMPLE = 1.5;
/** Transparent border kept around the island after cropping, in pixels. */
const CROP_MARGIN = 6;

/** Crop to what was drawn, so the island fills the space it's shown in. */
const cropToContent = (source: HTMLCanvasElement): HTMLCanvasElement => {
  const { width, height } = source;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.drawImage(source, 0, 0);
  const alpha = ctx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((alpha[(y * width + x) * 4 + 3] ?? 0) > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return canvas;
  const left = Math.max(minX - CROP_MARGIN, 0);
  const top = Math.max(minY - CROP_MARGIN, 0);
  const cropped = document.createElement('canvas');
  cropped.width = Math.min(maxX + CROP_MARGIN + 1, width) - left;
  cropped.height = Math.min(maxY + CROP_MARGIN + 1, height) - top;
  cropped
    .getContext('2d')
    ?.drawImage(
      canvas,
      left,
      top,
      cropped.width,
      cropped.height,
      0,
      0,
      cropped.width,
      cropped.height
    );
  return cropped;
};

/**
 * Render the course once, the way the game frames it, and return the frame
 * as a 2D canvas on a transparent background, cropped to the island (shown
 * as is: no image encoding or decoding). The WebGL context is freed straight
 * away, so a feed full of posts never holds many of them.
 * Decorative islets are left out.
 */
export const renderCourseSnapshot = (
  course: CourseDefinition,
  width: number,
  height: number
): HTMLCanvasElement => {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  try {
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio * OVERSAMPLE, MAX_PIXEL_RATIO)
    );
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new Scene();
    const course3d = createCourseScene(
      { ...course, islets: [] },
      createMaterials(),
      { birds: false }
    );
    // Pose the moving parts (windmill blades, spinners) at time zero.
    for (const updatable of course3d.updatables) updatable.update(0, 0);
    scene.add(course3d.root, createLighting(course3d.shadowBounds, 1024));

    const rig = new CameraRig(course3d.framingCenter);
    rig.fit(course3d.framingPoints, width / height);
    renderer.render(scene, rig.camera);
    // Read before anything else draws: the buffer isn't kept after this task.
    const image = cropToContent(renderer.domElement);

    disposeObject3D(scene);
    return image;
  } finally {
    disposeRenderer(renderer);
  }
};
