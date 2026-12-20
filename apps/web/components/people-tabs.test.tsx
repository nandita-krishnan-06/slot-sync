import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PeopleTabs } from "./people-tabs";

afterEach(cleanup);

describe("PeopleTabs (Task 037e)", () => {
  it("marks the current tab and says how many requests wait", () => {
    render(<PeopleTabs current="requests" waiting={2} />);
    const nav = screen.getByRole("navigation", { name: "People" });
    const requests = within(nav).getByRole("link", {
      name: "Requests, 2 waiting",
    });
    expect(requests.getAttribute("aria-current")).toBe("page");
    expect(requests.getAttribute("href")).toBe("/people?tab=requests");
    expect(
      within(nav).getByRole("link", { name: "Friends" }).getAttribute("href"),
    ).toBe("/people");
  });

  it("shows no count when nothing waits", () => {
    render(<PeopleTabs current="groups" />);
    expect(screen.getByRole("link", { name: "Requests" }).textContent).toBe(
      "Requests",
    );
  });
});
