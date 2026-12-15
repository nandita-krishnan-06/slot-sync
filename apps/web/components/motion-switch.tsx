import { cookies } from "next/headers";
import { setMotion } from "@/app/theme/actions";
import { Icon } from "@/components/icons";
import { MOTION_COOKIE, parseMotion } from "@/lib/motion";

/**
 * Pause motion (Task 034h, plan D9): one toggle button in a form, so it
 * works without JavaScript. It is pressed while motion is paused, which
 * screen readers hear from aria-pressed and sighted people see from the
 * underline bar and the play icon.
 */
export async function MotionSwitch() {
  const paused =
    parseMotion((await cookies()).get(MOTION_COOKIE)?.value) === "paused";
  return (
    <form action={setMotion} className="flex">
      <button
        type="submit"
        name="motion"
        value={paused ? "on" : "paused"}
        aria-pressed={paused}
        aria-label="Pause motion"
        title={paused ? "Motion paused. Press to resume" : "Pause motion"}
        className={`relative grid size-11 place-items-center rounded-control text-ink-quiet transition-colors duration-(--duration-quick) hover:bg-sheet hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${
          paused
            ? "text-ink after:absolute after:inset-x-3 after:bottom-1.5 after:h-0.5 after:rounded-full after:bg-ink"
            : ""
        }`}
      >
        <Icon name={paused ? "play" : "pause"} size={18} />
      </button>
    </form>
  );
}
