import { cookies } from "next/headers";
import { setMotion } from "@/app/theme/actions";
import { SettingChoices, type Choice } from "@/components/setting-choices";
import { MOTION_COOKIE, parseMotion } from "@/lib/motion";

const CHOICES: Choice[] = [
  { value: "system", label: "Match device", icon: "system" },
  { value: "on", label: "On", icon: "play" },
  { value: "off", label: "Off", icon: "pause" },
];

/**
 * The Motion setting (Task 037a, plan D4): Match device, On or Off. It
 * replaces the Pause button, which could only pause and so seemed to do
 * nothing on devices that already ask for reduced motion.
 */
export async function MotionSwitch() {
  const current = parseMotion((await cookies()).get(MOTION_COOKIE)?.value);
  return (
    <SettingChoices
      label="Motion"
      name="motion"
      current={current}
      choices={CHOICES}
      action={setMotion}
    />
  );
}
