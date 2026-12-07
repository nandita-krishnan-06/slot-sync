export function SoftJoin({ className }: { className: string }) {
  return (
    <div className={className}>
      <span>slotsync</span>
      <svg viewBox="0 0 180 22" aria-hidden="true">
        <path
          d="M12 8Q39 19 75 12T137 9q13 4 31-2"
          stroke="var(--id-blue)"
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M75 12q13-3 29-5"
          stroke="var(--id-coral)"
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
