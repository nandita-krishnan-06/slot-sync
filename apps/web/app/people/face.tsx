import { initials, personHue } from "@/lib/find-colors";

/**
 * A person's face on People (Task 037e): their photo when the API gave this
 * viewer one, otherwise their initials on their own colour. Decorative,
 * because the name is always written next to it.
 */
export function Face({
  name,
  username,
  photo,
  size,
  className = "",
}: {
  name: string;
  username: string;
  photo: string | null;
  size: number;
  className?: string;
}) {
  const style = { width: size, height: size, fontSize: size * 0.3 };
  if (photo)
    return (
      // A signed Storage URL that expires within the hour (see Avatar).
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photo}
        alt=""
        aria-hidden="true"
        data-testid="photo-avatar"
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className={`pp-face ${className}`}
        style={style}
      />
    );
  return (
    <span
      aria-hidden="true"
      data-testid="default-avatar"
      data-hue={personHue(username)}
      className={`pp-face ${className}`}
      style={style}
    >
      {initials(name)}
    </span>
  );
}
