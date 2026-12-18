"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Profile } from "@/lib/api";
import {
  Field,
  PRIMARY,
  SuggestField,
  UniversityStep,
} from "@/app/onboarding/fields";
import { DEGREES, DEPARTMENTS } from "@/lib/study-options";
import {
  draftFromProfile,
  graduationYearRange,
  toUpdateRequest,
  validateEdit,
  type FieldErrors,
  type OnboardingDraft,
} from "@/app/onboarding/logic";
import { saveProfile } from "./actions";

const FIELD_IDS: Record<string, string> = {
  display_name: "display-name",
  university: "university-search",
  degree: "degree",
  department: "department",
  graduation_year: "graduation-year",
};

export function ProfileEditor({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [draft, setDraft] = useState<OnboardingDraft>(() =>
    draftFromProfile(profile),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const focusField = useRef<string | null>(null);

  useEffect(() => {
    if (focusField.current) {
      document.getElementById(focusField.current)?.focus();
      focusField.current = null;
    }
  }, [errors]);

  const update = (changes: Partial<OnboardingDraft>) => {
    setMessage(null);
    setDraft((current) => ({ ...current, ...changes }));
  };

  function showErrors(next: FieldErrors) {
    const first = Object.keys(next)[0];
    focusField.current = first ? (FIELD_IDS[first] ?? null) : null;
    setErrors(next);
  }

  function save() {
    const found = validateEdit(draft);
    if (Object.keys(found).length > 0) {
      showErrors(found);
      return;
    }
    setErrors({});
    startTransition(async () => {
      const result = await saveProfile(toUpdateRequest(draft));
      if (result.ok) {
        setMessage({ text: "Profile saved.", ok: true });
        router.refresh();
      } else if ("fieldErrors" in result) {
        showErrors(result.fieldErrors);
      } else {
        setMessage({ text: result.error, ok: false });
      }
    });
  }

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Field
        id="display-name"
        label="Your name"
        value={draft.displayName}
        onChange={(displayName) => update({ displayName })}
        error={errors.display_name}
        inputProps={{ autoComplete: "name", maxLength: 60 }}
      />
      <UniversityStep draft={draft} update={update} error={errors.university} />
      <SuggestField
        id="degree"
        options={DEGREES}
        listLabel="Degrees"
        hint="Pick one or type your own."
        label="Degree or programme"
        optional
        value={draft.degree}
        onChange={(degree) => update({ degree })}
        error={errors.degree}
        inputProps={{ maxLength: 80 }}
      />
      <SuggestField
        id="department"
        options={DEPARTMENTS}
        listLabel="Departments"
        hint="Pick one or type your own."
        label="Department"
        optional
        value={draft.department}
        onChange={(department) => update({ department })}
        error={errors.department}
        inputProps={{ maxLength: 80 }}
      />
      <Field
        id="graduation-year"
        label="Expected graduation year"
        optional
        value={draft.graduationYear}
        onChange={(graduationYear) => update({ graduationYear })}
        error={errors.graduation_year}
        inputProps={{
          type: "number",
          inputMode: "numeric",
          min: graduationYearRange()[0],
          max: graduationYearRange()[1],
        }}
      />
      <div aria-live="polite" role="status" className="min-h-6">
        {message ? (
          <p className={message.ok ? "text-success" : "text-danger"}>
            {message.text}
          </p>
        ) : null}
      </div>
      <button type="submit" disabled={pending} className={PRIMARY}>
        {pending ? "Saving…" : "Save changes"}
      </button>
    </form>
  );
}
