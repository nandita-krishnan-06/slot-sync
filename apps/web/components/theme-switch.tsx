import { cookies } from "next/headers";
import { setTheme } from "@/app/theme/actions";
import { Icon, type IconName } from "@/components/icons";
import { THEME_COOKIE, type Theme, parseTheme } from "@/lib/theme";

const CHOICES: { value: Theme; label: string; icon: IconName }[] = [
  { value: "light", label: "Light", icon: "sun" },
  { value: "dark", label: "Dark", icon: "moon" },
  { value: "system", label: "Match device", icon: "system" },
];

/**
 * Light, Dark or Match device (Task 034 plan D3). Three submit buttons in
 * one form, so it works without JavaScript. The chosen one is marked with
 * aria-pressed and an underline bar, not colour alone.
 */
export async function ThemeSwitch() {
  const current = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <form action={setTheme} role="group" aria-label="Theme" className="flex">
      {CHOICES.map((choice) => {
        const pressed = current === choice.value;
        return (
          <button
            key={choice.value}
            type="submit"
            name="theme"
            value={choice.value}
            aria-pressed={pressed}
            aria-label={choice.label}
            title={choice.label}
            className={`relative grid size-11 place-items-center rounded-control text-ink-quiet transition-colors duration-(--duration-quick) hover:bg-sheet hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${
              pressed
                ? "text-ink after:absolute after:inset-x-3 after:bottom-1.5 after:h-0.5 after:rounded-full after:bg-ink"
                : ""
            }`}
          >
            <Icon name={choice.icon} size={18} />
          </button>
        );
      })}
    </form>
  );
}
