"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { finishOnboarding } from "./actions";
import {
  Field,
  PRIMARY,
  SECONDARY,
  SuggestField,
  UniversityStep,
} from "./fields";
import { DEGREES, DEPARTMENTS } from "@/lib/study-options";
import {
  EMPTY_DRAFT,
  STEPS,
  graduationYearRange,
  normaliseUsername,
  stepForErrors,
  toRequest,
  validateStep,
  type FieldErrors,
  type OnboardingDraft,
} from "./logic";
import { HEADING, HINT, SECTION, TITLE } from "@/components/ui";
import "./onboarding.css";

const STEP_LABELS = ["You", "University", "Details", "Finish"];

/** Up to two initials, from the first and last words of the name. */
function initials(name: string) {
  const words = name.split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const last = words.length > 1 ? words[words.length - 1][0] : "";
  return (words[0][0] + last).toUpperCase();
}

/**
 * Where you are in the four steps (Task 037g, approved design): dots on a
 * line that fills as you go, a tick on each finished step and a soft pulse
 * on the current one. The visible "Step n of 4" below says it in words.
 */
function Stepper({ step }: { step: number }) {
  return (
    <ol className="ob-stepper" aria-hidden="true">
      {STEP_LABELS.map((label, index) => (
        <li
          key={label}
          data-state={
            index < step ? "done" : index === step ? "current" : "todo"
          }
        >
          <span className="ob-dot">
            {index < step ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                <path
                  d="M5 12l5 5 9-10"
                  stroke="currentColor"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              index + 1
            )}
          </span>
          <span className="ob-label">{label}</span>
        </li>
      ))}
    </ol>
  );
}

/** The next few graduation years as one-tap choices; the field takes any. */
function YearChips({
  value,
  onPick,
}: {
  value: string;
  onPick: (year: string) => void;
}) {
  const first = new Date().getUTCFullYear();
  const years = Array.from({ length: 5 }, (_, i) => String(first + i));
  return (
    <div className="ob-years" role="group" aria-label="Graduating in">
      {years.map((year) => (
        <button
          key={year}
          type="button"
          aria-pressed={value.trim() === year}
          onClick={() => onPick(year)}
        >
          {year}
        </button>
      ))}
    </div>
  );
}

/** Field ids per API field, used to move focus to the first problem. */
const FIELD_IDS: Record<string, string> = {
  display_name: "display-name",
  username: "username",
  university: "university-search",
  degree: "degree",
  department: "department",
  graduation_year: "graduation-year",
};

export function OnboardingWizard() {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<OnboardingDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusField = useRef<string | null>(null);
  const firstRender = useRef(true);

  // Move focus to the new step's heading (or to the field that needs fixing)
  // so keyboard and screen reader users know the step changed.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const target = focusField.current
      ? document.getElementById(focusField.current)
      : headingRef.current;
    focusField.current = null;
    target?.focus();
  }, [step, errors]);

  const update = (changes: Partial<OnboardingDraft>) =>
    setDraft((current) => ({ ...current, ...changes }));

  function showErrors(next: FieldErrors) {
    setErrors(next);
    const first = Object.keys(next)[0];
    focusField.current = first ? (FIELD_IDS[first] ?? null) : null;
  }

  function goNext() {
    const stepErrors = validateStep(step, draft);
    if (Object.keys(stepErrors).length > 0) {
      showErrors(stepErrors);
      return;
    }
    setErrors({});
    setFormError(null);
    setStep(step + 1);
  }

  function goBack() {
    setErrors({});
    setFormError(null);
    setStep(step - 1);
  }

  function finish() {
    setFormError(null);
    startTransition(async () => {
      const result = await finishOnboarding(toRequest(draft));
      // Success redirects to Home, so only failures return here.
      if ("fieldErrors" in result) {
        setStep(stepForErrors(result.fieldErrors));
        showErrors(result.fieldErrors);
      } else {
        setFormError(result.error);
      }
    });
  }

  return (
    <div className="space-y-6">
      <header className="ob-head">
        <Stepper step={step} />
        <p className="ob-count">
          Step {step + 1} of {STEPS.length}
        </p>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className={`${TITLE} focus:outline-none`}
        >
          {STEPS[step].title}
        </h1>
      </header>

      <form
        key={step}
        noValidate
        className="ob-step space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (step < STEPS.length - 1) goNext();
          else finish();
        }}
      >
        {step === 0 ? (
          <>
            <Field
              id="display-name"
              label="Your name"
              value={draft.displayName}
              onChange={(displayName) => update({ displayName })}
              error={errors.display_name}
              hint="How friends will see you. You can change it later."
              inputProps={{ autoComplete: "name", maxLength: 60 }}
            />
            <Field
              id="username"
              label="Username"
              value={draft.username}
              onChange={(username) => update({ username })}
              error={errors.username}
              hint="3 to 24 lowercase letters, digits or underscores, starting with a letter. Friends find you by it. It can't be changed later."
              inputProps={{
                autoComplete: "username",
                autoCapitalize: "none",
                spellCheck: false,
                maxLength: 24,
              }}
            />
          </>
        ) : null}

        {step === 1 ? (
          <UniversityStep
            draft={draft}
            update={update}
            error={errors.university}
          />
        ) : null}

        {step === 2 ? (
          <>
            <p className="text-ink-quiet">
              These help friends recognise you. Skip any of them.
            </p>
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
            <YearChips
              value={draft.graduationYear}
              onPick={(graduationYear) => update({ graduationYear })}
            />
          </>
        ) : null}

        {step === 3 ? <Review draft={draft} /> : null}

        <div aria-live="polite" role="status" className="min-h-6">
          {formError ? <p className="text-danger">{formError}</p> : null}
        </div>

        <div className="ob-nav">
          {step > 0 ? (
            <button type="button" onClick={goBack} className={SECONDARY}>
              Back
            </button>
          ) : null}
          <button type="submit" disabled={pending} className={PRIMARY}>
            {step < STEPS.length - 1 ? "Next" : pending ? "Saving…" : "Finish"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Review({ draft }: { draft: OnboardingDraft }) {
  const rows: [string, string][] = [
    ["Name", draft.displayName.trim()],
    ["Username", normaliseUsername(draft.username)],
    [
      "University",
      draft.notListed
        ? draft.customUniversity.trim()
        : (draft.universityName ?? ""),
    ],
    ["Degree or programme", draft.degree.trim() || "Not given"],
    ["Department", draft.department.trim() || "Not given"],
    ["Expected graduation year", draft.graduationYear.trim() || "Not given"],
  ];
  const name = draft.displayName.trim();
  return (
    <div className="space-y-5">
      <div className="ob-card" aria-hidden="true">
        <span className="ob-initials">{initials(name)}</span>
        <span>
          <strong>{name}</strong>
          <span>@{normaliseUsername(draft.username)}</span>
        </span>
      </div>
      <dl className={`space-y-2 ${SECTION}`}>
        {rows.map(([term, value]) => (
          <div key={term}>
            <dt className={HINT}>{term}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <section
        aria-labelledby="privacy-heading"
        className={`space-y-2 ${SECTION}`}
      >
        <h2 id="privacy-heading" className={HEADING}>
          Who sees your timetable
        </h2>
        <p>
          By default, friends and members of your groups can see your full
          academic timetable, including subjects and classrooms. Strangers never
          can. After you finish, you can limit this to free or busy times only,
          for everyone or for particular friends, in Settings, Privacy. Personal
          busy blocks are always private: others only see that you are busy.
        </p>
      </section>
      <p className="text-ink-quiet">
        Your username <strong>{normaliseUsername(draft.username)}</strong> is
        permanent once you finish.
      </p>
    </div>
  );
}
