import type {
  Profile,
  ProfileCreate,
  ProfileField,
  ProfileUpdate,
} from "@/lib/api";

/** Everything the wizard collects, as typed. Kept in browser memory only. */
export type OnboardingDraft = {
  displayName: string;
  username: string;
  universityId: string | null;
  universityName: string | null;
  notListed: boolean;
  customUniversity: string;
  degree: string;
  department: string;
  graduationYear: string;
};

export const EMPTY_DRAFT: OnboardingDraft = {
  displayName: "",
  username: "",
  universityId: null,
  universityName: null,
  notListed: false,
  customUniversity: "",
  degree: "",
  department: "",
  graduationYear: "",
};

export const STEPS = [
  { title: "About you", fields: ["display_name", "username"] },
  { title: "Your university", fields: ["university"] },
  {
    title: "Optional details",
    fields: ["degree", "department", "graduation_year"],
  },
  { title: "Review and finish", fields: [] },
] as const satisfies readonly { title: string; fields: ProfileField[] }[];

export type FieldErrors = Partial<Record<ProfileField, string>>;

// Mirrors the API's rules so people hear about mistakes before submitting.
// The API and database remain the authority.
const USERNAME = /^[a-z][a-z0-9_]{2,23}$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

export function normaliseUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function graduationYearRange(now = new Date()): [number, number] {
  const year = now.getUTCFullYear();
  return [year - 10, year + 8];
}

function textError(
  value: string,
  low: number,
  high: number,
  label: string,
): string | undefined {
  const text = value.trim();
  if (text.length < low || text.length > high) {
    return low === 1
      ? `${label} must be at most ${high} characters.`
      : `${label} must be ${low} to ${high} characters.`;
  }
  if (CONTROL.test(text)) return `${label} contains characters we can't save.`;
  return undefined;
}

export function validateStep(
  step: number,
  draft: OnboardingDraft,
  now = new Date(),
): FieldErrors {
  const errors: FieldErrors = {};
  if (step === 0) {
    if (!draft.displayName.trim()) errors.display_name = "Enter your name.";
    else {
      const message = textError(draft.displayName, 1, 60, "Name");
      if (message) errors.display_name = message;
    }
    if (!USERNAME.test(normaliseUsername(draft.username))) {
      errors.username =
        "Use 3 to 24 lowercase letters, digits or underscores, starting with a letter.";
    }
  }
  if (step === 1) {
    if (draft.notListed) {
      const message = textError(
        draft.customUniversity,
        2,
        120,
        "University name",
      );
      if (message) errors.university = message;
    } else if (!draft.universityId) {
      errors.university =
        "Choose your university, or select “My university isn't listed”.";
    }
  }
  if (step === 2) {
    for (const [field, label] of [
      ["degree", "Degree"],
      ["department", "Department"],
    ] as const) {
      if (draft[field].trim()) {
        const message = textError(draft[field], 1, 80, label);
        if (message) errors[field] = message;
      }
    }
    if (draft.graduationYear.trim()) {
      const [low, high] = graduationYearRange(now);
      const year = Number(draft.graduationYear);
      if (!Number.isInteger(year) || year < low || year > high) {
        errors.graduation_year = `Enter a year between ${low} and ${high}.`;
      }
    }
  }
  return errors;
}

/** The first step that holds any of the given field errors. */
export function stepForErrors(errors: FieldErrors): number {
  const index = STEPS.findIndex((step) =>
    step.fields.some((field: ProfileField) => errors[field]),
  );
  return index === -1 ? STEPS.length - 1 : index;
}

function optional(value: string): string | null {
  const text = value.trim();
  return text ? text : null;
}

export function toRequest(draft: OnboardingDraft): ProfileCreate {
  return {
    display_name: draft.displayName.trim(),
    username: normaliseUsername(draft.username),
    university_id: draft.notListed ? null : draft.universityId,
    custom_university: draft.notListed ? draft.customUniversity.trim() : null,
    degree: optional(draft.degree),
    department: optional(draft.department),
    graduation_year: draft.graduationYear.trim()
      ? Number(draft.graduationYear)
      : null,
  };
}

/** A draft pre-filled from a saved profile, for the profile editor. */
export function draftFromProfile(profile: Profile): OnboardingDraft {
  return {
    displayName: profile.display_name,
    username: profile.username,
    universityId: profile.university.id ?? null,
    universityName: profile.university.id ? profile.university.name : null,
    notListed: !profile.university.id,
    customUniversity: profile.university.id ? "" : profile.university.name,
    degree: profile.degree ?? "",
    department: profile.department ?? "",
    graduationYear: profile.graduation_year?.toString() ?? "",
  };
}

/** Validates every editable field (all but the permanent username). */
export function validateEdit(draft: OnboardingDraft, now = new Date()) {
  const errors = {
    ...validateStep(0, draft, now),
    ...validateStep(1, draft, now),
    ...validateStep(2, draft, now),
  };
  delete errors.username;
  return errors;
}

/** The PATCH body: every editable field, never the username. */
export function toUpdateRequest(draft: OnboardingDraft): ProfileUpdate {
  const request = toRequest(draft);
  return {
    display_name: request.display_name,
    university_id: request.university_id,
    custom_university: request.custom_university,
    degree: request.degree,
    department: request.department,
    graduation_year: request.graduation_year,
  };
}
