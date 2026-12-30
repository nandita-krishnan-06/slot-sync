import { initials, personHue } from "@/lib/find-colors";
import type { GroupSummary } from "@/lib/groups";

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

/**
 * Up to four faces of a group's other members, then "+N" for the rest
 * (Task 037e). Decorative: the member count is always written beside it.
 */
export function FaceStack({
  group,
  size,
}: {
  group: Pick<GroupSummary, "member_count" | "preview">;
  size: number;
}) {
  const others = group.member_count - 1;
  const more = others - group.preview.length;
  if (others <= 0)
    return <span className="pp-stack-alone">Only you so far</span>;
  return (
    <span className="pp-faces" aria-hidden="true">
      {group.preview.map((face) => (
        <Face
          key={face.username}
          name={face.display_name}
          username={face.username}
          photo={null}
          size={size}
        />
      ))}
      {more > 0 && (
        <span
          className="pp-face pp-face-more"
          style={{ width: size, height: size, fontSize: size * 0.3 }}
        >
          +{more}
        </span>
      )}
    </span>
  );
}
