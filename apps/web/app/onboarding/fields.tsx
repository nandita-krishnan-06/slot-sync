"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { suggest } from "@/lib/study-options";
import { index, search, type Indexed } from "@/lib/university-search";
import { findUniversities } from "./actions";
import type { OnboardingDraft } from "./logic";
import { HINT, INPUT, LABEL } from "@/components/ui";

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

/**
 * University picker (Task 036a): a text box with a list that opens as soon
 * as it has focus, showing every university A to Z, and narrows with each
 * letter typed. The whole list loads once and is filtered in the browser
 * (lib/university-search.ts), so results change instantly. Short names
 * work: "vit", "bits goa", "iit bombay". It follows the ARIA combobox
 * pattern: arrow keys move, Enter picks, Escape closes.
 */
/**
 * A text field with a list of suggestions (Task 036b). The list opens when
 * the field is focused and narrows as you type; anything typed is kept, so
 * a value that isn't listed is still allowed.
 */
export function SuggestField({
  options,
  listLabel,
  ...props
}: FieldProps & { options: readonly string[]; listLabel: string }) {
  const { id, label, value, onChange, error, hint, optional, inputProps } =
    props;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listRef = useRef<HTMLUListElement>(null);
  const matches = useMemo(() => {
    const found = suggest(options, value);
    // An exact pick shows the whole list again, like the university field.
    return found.length === 1 && found[0] === value ? [...options] : found;
  }, [options, value]);
  const listId = `${id}-options`;
  const optionId = (i: number) => `${id}-option-${i}`;
  const shown = open && matches.length > 0;
  const describedBy =
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined;

  useEffect(() => {
    if (active >= 0)
      listRef.current
        ?.querySelector(`#${CSS.escape(optionId(active))}`)
        ?.scrollIntoView?.({ block: "nearest" });
    // optionId only depends on id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  function pick(option: string) {
    onChange(option);
    setOpen(false);
    setActive(-1);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, matches.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && shown && active >= 0) {
      e.preventDefault();
      pick(matches[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className="relative space-y-1">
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
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          shown && active >= 0 ? optionId(active) : undefined
        }
        autoComplete="off"
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={INPUT}
        {...inputProps}
      />
      {shown ? (
        <ul
          id={listId}
          ref={listRef}
          role="listbox"
          aria-label={listLabel}
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-control border border-control bg-raised py-1 shadow-lg"
        >
          {matches.map((option, i) => (
            <li
              key={option}
              id={optionId(i)}
              role="option"
              aria-selected={option === value}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(option)}
              className={`cursor-pointer px-3 py-2 ${i === active ? "bg-sheet" : ""}`}
            >
              {option}
            </li>
          ))}
        </ul>
      ) : null}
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
  const [list, setList] = useState<Indexed[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  // Load the list once; retry a few times while the API wakes up.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async (attempt: number) => {
      const found = await findUniversities();
      if (cancelled) return;
      if (found.ok) {
        setList(index(found.universities));
        setFailed(false);
      } else if (attempt < 3) {
        timer = setTimeout(() => load(attempt + 1), 2000 * attempt);
      } else {
        setFailed(true);
      }
    };
    load(1);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const picked =
    draft.universityId !== null && query === (draft.universityName ?? "");
  const results = useMemo(
    () => (list ? search(list, picked ? "" : query) : []),
    [list, query, picked],
  );
  // The matches, then "isn't listed" as the last option.
  const count = results.length + 1;
  const activeIndex = Math.min(active, count - 1);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, open]);

  function choose(i: number) {
    if (i >= results.length) {
      update({ notListed: true, universityId: null, universityName: null });
    } else {
      const university = results[i];
      update({
        universityId: university.id,
        universityName: university.name,
        notListed: false,
      });
      setQuery(university.name);
    }
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, count - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      choose(activeIndex);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const errorId = error ? "university-error" : undefined;
  const optionId = (i: number) => `university-option-${i}`;

  return (
    <div className="space-y-4">
      <div className="relative space-y-1">
        <label htmlFor="university-search" className={LABEL}>
          Search for your university
        </label>
        <input
          id="university-search"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls="university-options"
          aria-autocomplete="list"
          aria-activedescendant={open ? optionId(activeIndex) : undefined}
          value={query}
          placeholder="Type a name or short name, like VIT or BITS"
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
            if (draft.universityId) {
              update({ universityId: null, universityName: null });
            }
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          aria-describedby={errorId}
          aria-invalid={error && !draft.notListed ? true : undefined}
          className={INPUT}
          autoComplete="off"
          spellCheck={false}
        />
        <div aria-live="polite" className="sr-only">
          {open && list ? `${results.length} universities found` : ""}
        </div>
        {open ? (
          <ul
            id="university-options"
            ref={listRef}
            role="listbox"
            aria-label="Universities"
            // Keep focus in the text box when scrolling or tapping the list.
            onMouseDown={(e) => e.preventDefault()}
            className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-control border border-control bg-raised py-1 shadow-lg"
          >
            {list === null && !failed ? (
              <li className="px-3 py-2 text-ink-quiet">
                Loading universities…
              </li>
            ) : null}
            {failed ? (
              <li className="px-3 py-2 text-danger">
                The university list is unavailable right now. You can enter your
                university below.
              </li>
            ) : null}
            {list && results.length === 0 ? (
              <li className="px-3 py-2 text-ink-quiet">
                No universities match that search.
              </li>
            ) : null}
            {results.map((university, i) => (
              <li
                key={university.id}
                id={optionId(i)}
                data-index={i}
                role="option"
                aria-selected={draft.universityId === university.id}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
                onMouseMove={() => setActive(i)}
                className={`cursor-pointer px-3 py-2 ${i === activeIndex ? "bg-sheet" : ""}`}
              >
                {university.name}
                {university.city ? (
                  <span className="text-ink-quiet">
                    {" "}
                    · {university.city}
                    {university.state ? `, ${university.state}` : ""}
                  </span>
                ) : null}
              </li>
            ))}
            <li
              id={optionId(results.length)}
              data-index={results.length}
              role="option"
              aria-selected={draft.notListed}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(results.length)}
              onMouseMove={() => setActive(results.length)}
              className={`cursor-pointer border-t border-line px-3 py-2 ${activeIndex === results.length ? "bg-sheet" : ""}`}
            >
              My university isn&apos;t listed
            </li>
          </ul>
        ) : null}
      </div>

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
