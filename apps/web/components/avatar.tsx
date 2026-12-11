/**
 * Profile picture. Shows the person's photo when the API gave this viewer a
 * signed URL for it (Task 033 decisions D3 and D4), otherwise the default
 * anonymous avatar, so "no photo" and "not allowed to see it" look the
 * same. It is decorative: the person's name is always shown next to it, so
 * screen readers skip the image.
 */
export function Avatar({
  size = 48,
  src = null,
}: {
  size?: number;
  src?: string | null;
}) {
  if (src) {
    return (
      // A signed Storage URL that expires within the hour: next/image would
      // cache and re-serve it from the web server, so a plain img is used.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        aria-hidden="true"
        data-testid="photo-avatar"
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className="shrink-0 rounded-full bg-slate-200 object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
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
