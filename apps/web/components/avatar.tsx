/**
 * Profile picture. Every profile shows this default anonymous avatar until
 * photo uploads exist (decision D7); the final artwork is chosen during
 * visual finishing. It is decorative: the person's name is always shown next
 * to it, so screen readers skip the image.
 */
export function Avatar({ size = 48 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      data-testid="default-avatar"
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200 text-slate-500"
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 24 24"
        width={size * 0.6}
        height={size * 0.6}
        fill="currentColor"
      >
        <circle cx="12" cy="8" r="4.5" />
        <path d="M3 21.5c0-4.7 4-8 9-8s9 3.3 9 8z" />
      </svg>
    </span>
  );
}
