import { cookies } from "next/headers";
import { setTheme } from "@/app/theme/actions";
import { SettingChoices, type Choice } from "@/components/setting-choices";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";

const CHOICES: Choice[] = [
  { value: "light", label: "Light", icon: "sun" },
  { value: "dark", label: "Dark", icon: "moon" },
  { value: "system", label: "Match device", icon: "system" },
];

/**
 * Light, Dark or Match device (Task 034 plan D3), in the account menu
 * since Task 037a (plan D8). Switching between light and dark spills the
 * new theme in like ink.
 */
export async function ThemeSwitch() {
  const current = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <SettingChoices
      label="Theme"
      name="theme"
      current={current}
      choices={CHOICES}
      action={setTheme}
    />
  );
}
