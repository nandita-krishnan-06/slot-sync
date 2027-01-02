import type { ReactNode } from "react";
import { SubmitButton } from "@/components/ui/submit-button";

export type ChoiceOption = {
  value: string;
  title: string;
  detail?: ReactNode;
  disabled?: boolean;
};

/**
 * A setting you change with one tap (Task 037f): every option is a submit
 * button in one form, so it saves at once and works without JavaScript.
 * The current option is marked with aria-pressed and a filled ring, not
 * colour alone. `cards` lays the options out as large cards with a line
 * of detail; otherwise they sit side by side as a segmented bar.
 */
export function Choices({
  action,
  label,
  field,
  current,
  options,
  hidden = {},
  cards = false,
}: {
  action: (formData: FormData) => Promise<void>;
  /** The group's accessible name, such as "What Ravi Kumar sees". */
  label: string;
  field: string;
  current: string;
  options: ChoiceOption[];
  hidden?: Record<string, string>;
  cards?: boolean;
}) {
  return (
    <form
      action={action}
      role="group"
      aria-label={label}
      className={cards ? "st-cards" : "st-segments"}
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {options.map((option) => (
        <SubmitButton
          key={option.value}
          name={field}
          value={option.value}
          aria-pressed={option.value === current}
          disabled={option.disabled}
          className={cards ? "st-card" : "st-segment"}
        >
          <span className="st-knob" aria-hidden="true" />
          <span className="st-choice-text">
            <strong>{option.title}</strong>
            {cards && option.detail ? (
              <>
                {" "}
                <span className="st-choice-detail">{option.detail}</span>
              </>
            ) : null}
          </span>
        </SubmitButton>
      ))}
    </form>
  );
}
