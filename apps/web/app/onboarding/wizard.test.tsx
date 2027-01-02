import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  findUniversities: vi.fn(),
  finishOnboarding: vi.fn(),
}));
vi.mock("./actions", () => actions);

import { OnboardingWizard } from "./wizard";

const UNI = {
  id: "0b6a3f7e-8f6c-4d8e-9a51-6f0e6b1f2c3d",
  name: "Example University",
  city: "Pune",
  state: "Maharashtra",
  aliases: [],
};

function type(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const next = () =>
  fireEvent.click(screen.getByRole("button", { name: "Next" }));

beforeEach(() => {
  actions.findUniversities.mockResolvedValue({ ok: true, universities: [UNI] });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function completeFirstTwoSteps() {
  type("Your name", "Asha Rao");
  type("Username", "Asha_Rao");
  next();
  await screen.findByRole("heading", { name: "Your university" });
  fireEvent.focus(screen.getByLabelText("Search for your university"));
  fireEvent.click(
    await screen.findByRole("option", { name: /Example University/ }),
  );
  next();
  await screen.findByRole("heading", { name: "Optional details" });
}

describe("OnboardingWizard", () => {
  it("shows the step count and blocks Next on invalid fields", async () => {
    render(<OnboardingWizard />);
    expect(screen.getByText("Step 1 of 4")).toBeTruthy();
    type("Username", "1bad");
    next();
    expect(await screen.findByText(/Enter your name/)).toBeTruthy();
    const username = screen.getByLabelText("Username");
    expect(username.getAttribute("aria-invalid")).toBe("true");
    // Focus moves to the first field with a problem.
    await waitFor(() =>
      expect(document.activeElement?.id).toBe("display-name"),
    );
    expect(screen.getByText("Step 1 of 4")).toBeTruthy();
  });

  it("keeps answers when going back and moves focus to each heading", async () => {
    render(<OnboardingWizard />);
    await completeFirstTwoSteps();
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe("Optional details"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByLabelText("Username") as HTMLInputElement).value).toBe(
      "Asha_Rao",
    );
  });

  it("fills the graduation year with one tap", async () => {
    render(<OnboardingWizard />);
    await completeFirstTwoSteps();
    const year = String(new Date().getUTCFullYear() + 1);
    const chip = screen.getByRole("button", { name: year });
    fireEvent.click(chip);
    expect(
      (screen.getByLabelText(/Expected graduation year/) as HTMLInputElement)
        .value,
    ).toBe(year);
    expect(chip.getAttribute("aria-pressed")).toBe("true");
  });

  it("sends one request at Finish with the review shown first", async () => {
    actions.finishOnboarding.mockResolvedValue({ ok: false, error: "x" });
    render(<OnboardingWizard />);
    await completeFirstTwoSteps();
    type(/Expected graduation year/, "2027");
    next();
    await screen.findByRole("heading", { name: "Review and finish" });
    expect(screen.getByText("asha_rao", { selector: "dd" })).toBeTruthy();
    expect(screen.getByText(/full academic timetable/)).toBeTruthy();
    expect(actions.finishOnboarding).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    });
    expect(actions.finishOnboarding).toHaveBeenCalledTimes(1);
    expect(actions.finishOnboarding.mock.calls[0][0]).toEqual({
      display_name: "Asha Rao",
      username: "asha_rao",
      university_id: UNI.id,
      custom_university: null,
      degree: null,
      department: null,
      graduation_year: 2027,
    });
  });

  // AC-01: duplicate usernames are rejected.
  it("returns to step 1 when the username is taken", async () => {
    actions.finishOnboarding.mockResolvedValue({
      ok: false,
      fieldErrors: { username: "That username is taken. Try another." },
    });
    render(<OnboardingWizard />);
    await completeFirstTwoSteps();
    next();
    await screen.findByRole("heading", { name: "Review and finish" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    });
    expect(
      await screen.findByText("That username is taken. Try another."),
    ).toBeTruthy();
    expect(screen.getByText("Step 1 of 4")).toBeTruthy();
    expect((screen.getByLabelText("Your name") as HTMLInputElement).value).toBe(
      "Asha Rao",
    );
  });

  // AC-01: an unlisted university can be entered.
  it(
    "offers a custom university when the list fails",
    { timeout: 15000 },
    async () => {
      actions.findUniversities.mockResolvedValue({ ok: false });
      render(<OnboardingWizard />);
      type("Your name", "Asha Rao");
      type("Username", "asha_rao");
      next();
      fireEvent.focus(screen.getByLabelText("Search for your university"));
      expect(
        await screen.findByText(/list is unavailable/, {}, { timeout: 8000 }),
      ).toBeTruthy();
      fireEvent.click(screen.getByRole("option", { name: /isn't listed/ }));
      type("University name", "Example College");
      next();
      expect(
        await screen.findByRole("heading", { name: "Optional details" }),
      ).toBeTruthy();
    },
  );
});
