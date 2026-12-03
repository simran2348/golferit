/** Spinner and message while the physics engine loads. */
export const PhysicsLoading = () => (
  <span className="inline-flex items-center gap-2" role="status">
    <span
      aria-hidden="true"
      className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-orange-500 desktop:h-5 desktop:w-5"
    />
    Warming up the physics…
  </span>
);
