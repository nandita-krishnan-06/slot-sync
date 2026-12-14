"use client";

import { useEffect, useState } from "react";
import type { University } from "@/lib/api";
import { findUniversities } from "./actions";
import type { OnboardingDraft } from "./logic";
import { CHECK, HINT, INPUT, LABEL } from "@/components/ui";

export {
  INPUT,
  BUTTON as PRIMARY,
  BUTTON_SECONDARY as SECONDARY,
} from "@/components/ui";

type FieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  optional?: boolean;
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>;
};

export function Field({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  optional,
  inputProps,
}: FieldProps) {
  const describedBy =
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={LABEL}>
        {label}
        {optional ? (
          <span className="font-normal text-ink-quiet"> (optional)</span>
        ) : null}
      </label>
      <input
        id={id}
        name={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={INPUT}
        {...inputProps}
      />
      {hint ? (
        <p id={`${id}-hint`} className={HINT}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** University search with a "not listed" option; used by onboarding and profile editing. */
export function UniversityStep({
  draft,
  update,
  error,
}: {
  draft: OnboardingDraft;
  update: (changes: Partial<OnboardingDraft>) => void;
  error?: string;
}) {
  const [query, setQuery] = useState(draft.universityName ?? "");
  const [results, setResults] = useState<University[] | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Wait for a pause in typing so each keystroke doesn't call the API.
    const timer = setTimeout(async () => {
      const found = await findUniversities(query);
      if (cancelled) return;
      setSearchFailed(!found.ok);
      setResults(found.ok ? found.universities : null);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const errorId = error ? "university-error" : undefined;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <label htmlFor="university-search" className={LABEL}>
          Search for your university
        </label>
        <input
          id="university-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-describedby={errorId}
          aria-invalid={error && !draft.notListed ? true : undefined}
          className={INPUT}
          autoComplete="off"
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="font-medium">Matching universities</legend>
        <div aria-live="polite" className="sr-only">
          {results ? `${results.length} universities found` : ""}
        </div>
        {searchFailed ? (
          <p className="text-danger">
            The university list is unavailable right now. Keep typing to try
            again, or enter your university below.
          </p>
        ) : null}
        {results?.length === 0 ? (
          <p className="text-ink-quiet">No universities match that search.</p>
        ) : null}
        {results?.map((university) => (
          <label key={university.id} className="flex items-start gap-2">
            <input
              type="radio"
              name="university"
              className={`mt-1 ${CHECK}`}
              checked={!draft.notListed && draft.universityId === university.id}
              onChange={() =>
                update({
                  universityId: university.id,
                  universityName: university.name,
                  notListed: false,
                })
              }
            />
            <span>
              {university.name}
              {university.city ? (
                <span className="text-ink-quiet">
                  {" "}
                  · {university.city}
                  {university.state ? `, ${university.state}` : ""}
                </span>
              ) : null}
            </span>
          </label>
        ))}
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name="university"
            className={`mt-1 ${CHECK}`}
            checked={draft.notListed}
            onChange={() => update({ notListed: true })}
          />
          <span>My university isn&apos;t listed</span>
        </label>
      </fieldset>

      {draft.notListed ? (
        <Field
          id="custom-university"
          label="University name"
          value={draft.customUniversity}
          onChange={(customUniversity) => update({ customUniversity })}
          error={error}
          inputProps={{ maxLength: 120, autoComplete: "organization" }}
        />
      ) : error ? (
        <p id="university-error" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
