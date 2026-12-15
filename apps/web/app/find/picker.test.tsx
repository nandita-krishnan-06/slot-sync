import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchPeople } from "@/lib/find";
import { Picker } from "./picker";

// The Field needs these browser APIs; jsdom has neither.
beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const data: SearchPeople = {
  me: { username: "asha", display_name: "Asha Rao", me: true },
  timezone: "Asia/Kolkata",
  groups: [],
  people: [
    {
      username: "ravi",
      display_name: "Ravi Kumar",
      friend: true,
      group_ids: [],
    },
    {
      username: "meera",
      display_name: "Meera Das",
      friend: true,
      group_ids: [],
    },
  ],
};

describe("Picker and the Magnetic Field", () => {
  it("draws a shape for each picked person, hidden from assistive technology", () => {
    render(
      <Picker data={data} selected={["meera"]} includeMe unavailable={[]} />,
    );
    const field = screen.getByTestId("magnetic-field");
    expect(field.getAttribute("aria-hidden")).toBe("true");
    expect(field.dataset.lobes).toBe("1");
    expect(
      screen.getByText(/It doesn.t show when anyone is free/),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("checkbox", { name: /Ravi Kumar/ }));
    // Reduced motion isn't set, so the change animates from the next frame;
    // the picked count, which screen readers hear, updates at once.
    expect(screen.getByText("2 people picked")).toBeTruthy();
  });

  it("has no field when there is nobody to pick", () => {
    render(
      <Picker
        data={{ ...data, people: [] }}
        selected={[]}
        includeMe
        unavailable={[]}
      />,
    );
    expect(screen.queryByTestId("magnetic-field")).toBeNull();
  });
});
