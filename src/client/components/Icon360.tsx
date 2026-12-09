type Icon360Props = {
  className?: string;
};

/**
 * "360°" with a turning arrow sweeping under it. Drawn in `currentColor`.
 */
export const Icon360 = ({ className }: Icon360Props) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <text
      x="12"
      y="11.8"
      textAnchor="middle"
      fontSize="7.2"
      fontWeight="800"
      fontFamily="system-ui, sans-serif"
      fill="currentColor"
      stroke="none"
    >
      360
    </text>
    {/* Degree sign. */}
    <circle cx="20.3" cy="5.3" r="1.1" strokeWidth={1.2} />
    {/* Left half of the sweep, ending in an arrow at the front. */}
    <path d="M3.4 12.6 A8.8 4.6 0 0 0 11.2 18.3" />
    <path d="M9.7 16.9 L11.2 18.3 L9.7 19.7" />
    {/* Right half, after a gap. */}
    <path d="M14.2 18.2 A8.8 4.6 0 0 0 20.6 12.6" />
  </svg>
);
