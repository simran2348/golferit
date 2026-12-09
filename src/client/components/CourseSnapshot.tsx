import { useEffect, useRef, useState } from 'react';
import type { CourseDefinition } from '../../shared/types/course';
import { loadSnapshot } from '../game/engine/loadSnapshot';

/** Re-render only when the space changes by more than this (CSS px). */
const SIZE_STEP = 40;
const RESIZE_DELAY_MS = 250;

type Size = { width: number; height: number };

/**
 * Still 3D picture of the course, as the game shows it. Three.js renders a
 * single frame, which is copied onto this canvas; nothing keeps running.
 * If WebGL isn't available the space just stays empty.
 */
export const CourseSnapshot = ({
  course,
  className = '',
}: {
  course: CourseDefinition;
  className?: string;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let timer = 0;
    const measure = () => {
      const width = Math.round(element.clientWidth / SIZE_STEP) * SIZE_STEP;
      const height = Math.round(element.clientHeight / SIZE_STEP) * SIZE_STEP;
      setSize((previous) =>
        previous?.width === width && previous.height === height
          ? previous
          : { width, height }
      );
    };
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, RESIZE_DELAY_MS);
    });
    observer.observe(element);
    measure();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!size || size.width < SIZE_STEP || size.height < SIZE_STEP) return;
    let cancelled = false;
    loadSnapshot()
      .then(({ renderCourseSnapshot }) => {
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return;
        const picture = renderCourseSnapshot(course, size.width, size.height);
        canvas.width = picture.width;
        canvas.height = picture.height;
        canvas.getContext('2d')?.drawImage(picture, 0, 0);
        setReady(true);
      })
      .catch((error: unknown) => {
        console.warn('Course picture unavailable', error);
      });
    return () => {
      cancelled = true;
    };
  }, [course, size]);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`${course.name} in 3D`}
        className={`absolute inset-0 h-full w-full object-contain ${
          ready ? 'animate-notice-in' : 'invisible'
        }`}
      />
    </div>
  );
};
