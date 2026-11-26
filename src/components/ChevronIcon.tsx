/** Chevron SVG net (pointe vers le bas) ; la rotation éventuelle se fait en CSS. */
export default function ChevronIcon({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={`chevron-icon${className ? ` ${className}` : ""}`}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M4 6l4 4 4-4" />
    </svg>
  );
}
