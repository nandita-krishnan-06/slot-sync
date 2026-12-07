import { expect, test } from "@playwright/test";

test("navigation, segmented views and roving tabs expose their state immediately", async ({
  page,
}) => {
  await page.goto("/interactions");
  const navigation = page.getByRole("navigation", {
    name: "Study destinations",
  });
  await expect(navigation.getByRole("link", { name: "Home" })).toHaveAttribute(
    "aria-current",
    "location",
  );
  await navigation.getByRole("link", { name: "Timetable" }).press("Enter");
  await expect(page).toHaveURL(/#timetable$/);
  await expect(
    navigation.getByRole("link", { name: "Timetable" }),
  ).toHaveAttribute("aria-current", "location");
  await page.getByRole("radio", { name: "Week" }).press("Space");
  await expect(
    page.getByRole("list", { name: "Tuesday timetable" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sort by course" }).press("Space");
  await expect(
    page
      .getByRole("list", { name: "Monday timetable" })
      .getByRole("listitem")
      .first(),
  ).toContainText("Applied Mathematics");
  await page.getByRole("button", { name: "Expanded details" }).press("Space");
  await expect(page.getByText("Tutorial · Room C-102")).toBeVisible();
  await page.getByRole("radio", { name: "Day", exact: true }).press("Space");
  await page.getByRole("radio", { name: "Tuesday" }).press("Space");
  await expect(
    page.getByRole("list", { name: "Monday timetable" }),
  ).toHaveCount(0);
  await page.getByRole("radio", { name: "Calendar" }).press("Space");
  await expect(page.getByText("Monday · 12:00–14:00")).toBeVisible();

  const friends = page.getByRole("tab", { name: "Friends" });
  const groups = page.getByRole("tab", { name: "Groups" });
  const requests = page.getByRole("tab", { name: "Requests" });
  await friends.press("ArrowRight");
  await expect(groups).toBeFocused();
  await expect(groups).toHaveAttribute("aria-selected", "true");
  await page.getByText("Studio group").press("Enter");
  await expect(page.getByRole("tabpanel", { name: "Groups" })).toContainText(
    "Farah Khan",
  );
  await groups.press("End");
  await expect(requests).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Requests" })).toBeVisible();
  await requests.press("Home");
  await expect(friends).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Friends" })).toBeVisible();
});

test("fixture outcomes control pending, failure and retry while keeping button focus", async ({
  page,
}) => {
  await page.goto("/interactions");
  await page.getByRole("radio", { name: "Failure" }).press("Space");
  const save = page.getByRole("button", { name: "Save timetable" });
  await save.press("Space");
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText("Saving sample…")).toBeVisible();
  const bounds = await save.boundingBox();
  await expect(page.getByText("Save failed.")).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry save" });
  await expect(retry).toBeFocused();
  expect(await retry.boundingBox()).toEqual(bounds);
  await page.getByRole("radio", { name: "Success" }).press("Space");
  await retry.press("Enter");
  await expect(page.getByText("Sample saved.")).toBeVisible();
  await expect(save).toBeFocused();
  for (const [name, status] of [
    ["Confirm timetable", "Sample confirmed."],
    ["Copy available slot", "Copy simulated."],
    ["Retry search", "Sample retry complete."],
  ]) {
    await page.getByRole("button", { name }).press("Enter");
    await expect(page.getByText(status)).toBeVisible();
  }
});

test("participant reversals maintain authoritative selection and removal focus", async ({
  page,
}) => {
  await page.goto("/interactions#people");
  const svg = page.getByTestId("field-svg");
  await svg.scrollIntoViewIfNeeded();
  await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
  const person = page.getByRole("button", { name: "Farah Khan", exact: true });
  await person.press("Space");
  await expect(person).toHaveAttribute("aria-pressed", "true");
  await expect(svg).toHaveAttribute("data-active", "true");
  await person.evaluate(async (button) => {
    for (let count = 0; count < 6; count++) {
      (button as HTMLButtonElement).click();
      await new Promise(requestAnimationFrame);
    }
  });
  await expect(person).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("3 selected", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remove Farah Khan" }).press("Enter");
  await expect(person).toBeFocused();
  await expect(person).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
  await expect(svg).toHaveAttribute("data-active", "false", { timeout: 5000 });
  await page.getByRole("link", { name: "SlotSync identity study" }).click();
  await expect(page).toHaveURL(/\/identity$/);
});

test("mobile touch navigation and selection use the same current state", async ({
  browser,
  browserName,
}) => {
  test.skip(
    browserName === "firefox",
    "Playwright Firefox has no mobile emulation.",
  );
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    await page.goto("http://127.0.0.1:3012/interactions");
    const people = page.getByRole("link", { name: "People", exact: true });
    await people.tap();
    await expect(people).toHaveAttribute("aria-current", "location");
    const person = page.getByRole("button", { name: "Diya Sen", exact: true });
    await person.tap();
    await expect(person).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("field-svg")).toHaveAttribute(
      "data-lobes",
      "3",
    );
    await page.getByRole("button", { name: "Remove Diya Sen" }).tap();
    await expect(person).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("320 px reflow, theme contrast, focus and reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto("/interactions");
  const nav = page.getByRole("navigation", { name: "Study destinations" });
  await expect(nav).toHaveCSS("position", "fixed");
  for (const link of await nav.getByRole("link").all()) {
    const target = (await link.boundingBox())!;
    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(target.height).toBeGreaterThanOrEqual(44);
  }
  const theme = page.getByRole("button", { name: "Dark mode" });
  for (
    let stop = 0;
    stop < 3 &&
    !(await theme.evaluate((button) => button === document.activeElement));
    stop++
  ) {
    await page.keyboard.press("Tab");
  }
  await expect(theme).toBeFocused();
  await expect(theme).toHaveCSS("outline-style", "solid");
  for (const name of ["light", "dark"]) {
    if (name === "dark") await theme.press("Space");
    await expect(page.locator("main")).toHaveAttribute("data-theme", name);
    const ratios = await page.evaluate(() => {
      const style = getComputedStyle(document.querySelector("main")!);
      const lum = (token: string) => {
        const rgb = style
          .getPropertyValue("--iq-" + token)
          .trim()
          .slice(1);
        return [0, 2, 4].reduce((sum, offset, index) => {
          const raw = parseInt(rgb.slice(offset, offset + 2), 16) / 255;
          const value =
            raw <= 0.04045 ? raw / 12.92 : ((raw + 0.055) / 1.055) ** 2.4;
          return sum + value * [0.2126, 0.7152, 0.0722][index];
        }, 0);
      };
      const ratio = (a: string, b: string) => {
        const values = [lum(a), lum(b)].sort((x, y) => y - x);
        return (values[0] + 0.05) / (values[1] + 0.05);
      };
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        text: Math.min(
          ratio("ink", "paper"),
          ratio("quiet", "paper"),
          ratio("quiet", "stock"),
          ratio("danger", "paper"),
        ),
        focus: Math.min(ratio("focus", "paper"), ratio("focus", "stock")),
      };
    });
    expect(ratios.overflow).toBe(0);
    expect(ratios.text).toBeGreaterThanOrEqual(4.5);
    expect(ratios.focus).toBeGreaterThanOrEqual(3);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByText("Timetable setup", { exact: true }).press("Enter");
  await expect(
    page.getByText("Add your classes,", { exact: false }),
  ).toBeVisible();
  await expect(page.locator(".iq-reveal-art")).toHaveCSS(
    "animation-name",
    "none",
  );
  await nav.getByRole("link", { name: "People" }).press("Enter");
  await page
    .getByRole("button", { name: "Diya Sen", exact: true })
    .press("Space");
  await expect(page.getByText("3 selected", { exact: true })).toBeVisible();
  await expect(page.getByTestId("field-svg")).toHaveAttribute(
    "data-active",
    "false",
  );
  await expect(page.locator(".iq-roster li").first()).toHaveCSS(
    "transform",
    "none",
  );
});
