import { describe, expect, it } from "vitest";
import type { Profile } from "@/lib/api";
import {
  EMPTY_DRAFT,
  draftFromProfile,
  stepForErrors,
  toRequest,
  toUpdateRequest,
  validateEdit,
  validateStep,
  type OnboardingDraft,
} from "./logic";

const NOW = new Date("2026-12-08T12:00:00Z");
const UNI = "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d";

const draft = (changes: Partial<OnboardingDraft> = {}): OnboardingDraft => ({
  ...EMPTY_DRAFT,
  displayName: "Asha Rao",
  username: "asha_rao",
  universityId: UNI,
  universityName: "Example University",
  ...changes,
});

describe("validateStep", () => {
  it("accepts a complete first step and lowercases usernames", () => {
    expect(validateStep(0, draft({ username: " Asha_Rao " }), NOW)).toEqual({});
  });

  it.each(["ab", "1asha", "asha-rao", "a".repeat(25), "āsha"])(
    "rejects username %s",
    (username) => {
      expect(validateStep(0, draft({ username }), NOW).username).toBeTruthy();
    },
  );

  it("requires a name without control characters", () => {
    expect(validateStep(0, draft({ displayName: "  " }), NOW)).toHaveProperty(
      "display_name",
    );
    expect(
      validateStep(0, draft({ displayName: "Asha\u0007" }), NOW),
    ).toHaveProperty("display_name");
  });

  it("requires a listed or custom university", () => {
    expect(validateStep(1, draft({ universityId: null }), NOW)).toHaveProperty(
      "university",
    );
    expect(
      validateStep(1, draft({ notListed: true, customUniversity: "X" }), NOW),
    ).toHaveProperty("university");
    expect(
      validateStep(
        1,
        draft({ notListed: true, customUniversity: "Example College" }),
        NOW,
      ),
    ).toEqual({});
  });

  it("allows skipping optional details but checks the year range", () => {
    expect(validateStep(2, draft(), NOW)).toEqual({});
    expect(validateStep(2, draft({ graduationYear: "2027" }), NOW)).toEqual({});
    for (const year of ["2015", "2035", "20.5", "abc"]) {
      expect(
        validateStep(2, draft({ graduationYear: year }), NOW),
      ).toHaveProperty("graduation_year");
    }
  });
});

describe("toRequest", () => {
  it("trims, lowercases and sends exactly one university", () => {
    expect(
      toRequest(
        draft({
          displayName: " Asha ",
          username: "Asha_Rao",
          degree: " ",
          graduationYear: "2027",
        }),
      ),
    ).toEqual({
      display_name: "Asha",
      username: "asha_rao",
      university_id: UNI,
      custom_university: null,
      degree: null,
      department: null,
      graduation_year: 2027,
    });
    const custom = toRequest(
      draft({ notListed: true, customUniversity: " Example College " }),
    );
    expect(custom.university_id).toBeNull();
    expect(custom.custom_university).toBe("Example College");
  });
});

it("stepForErrors returns the first step with a problem", () => {
  expect(stepForErrors({ username: "taken" })).toBe(0);
  expect(stepForErrors({ university: "x", graduation_year: "y" })).toBe(1);
  expect(stepForErrors({ graduation_year: "y" })).toBe(2);
  expect(stepForErrors({})).toBe(3);
});

describe("profile editing", () => {
  const profile: Profile = {
    username: "asha_rao",
    display_name: "Asha Rao",
    university: { id: null, name: "Example College" },
    degree: "B.Tech",
    department: null,
    graduation_year: 2027,
    created_at: "2026-12-08T10:00:00Z",
    updated_at: "2026-12-08T10:00:00Z",
  };

  it("round-trips a saved profile without the username", () => {
    const editable = draftFromProfile(profile);
    expect(editable.notListed).toBe(true);
    expect(validateEdit(editable, NOW)).toEqual({});
    const body = toUpdateRequest(editable);
    expect(body).not.toHaveProperty("username");
    expect(body).toEqual({
      display_name: "Asha Rao",
      university_id: null,
      custom_university: "Example College",
      degree: "B.Tech",
      department: null,
      graduation_year: 2027,
    });
  });
});
