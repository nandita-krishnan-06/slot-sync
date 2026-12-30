import { expect, test } from "@playwright/test";
import { befriend, onboardedPerson } from "./helpers";

// A tiny synthetic PNG (64 x 48, one colour).
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAIAAAAuKetIAAAARUlEQVR42u3PAQkAMAgAMH0GwxrHqG8hCFuDZfXEZS+OExAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQENjzAVVrAYzHxjhOAAAAAElFTkSuQmCC",
  "base64",
);

test("upload a profile photo and choose who sees it (Task 033b)", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");
  const neha = await onboardedPerson(browser, request, "Neha Shah");
  await befriend(asha, ravi);

  // No photo yet: the default picture everywhere.
  await asha.page.goto("/profile?sheet=photo");
  const section = asha.page.locator("#photo");
  await expect(section.getByTestId("default-avatar")).toBeVisible();
  await expect(asha.page.getByTestId("photo-audience")).toContainText(
    "Who sees it: Friends.",
  );

  // Choose a file: a preview appears before anything is saved.
  await asha.page.getByLabel("Choose a photo").setInputFiles({
    name: "me.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(asha.page.getByTestId("photo-preview")).toBeVisible();
  await asha.page.getByRole("button", { name: "Save photo" }).click();
  await expect(asha.page.getByTestId("photo-notice")).toHaveText(
    "Photo saved.",
  );
  const own = section.getByTestId("photo-avatar");
  await expect(own).toBeVisible();
  // The image really loads from Storage (naturalWidth is 0 on failure).
  await expect
    .poll(() => own.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(256);

  // Home shows it too.
  await asha.page.goto("/home");
  await expect(asha.page.getByTestId("photo-avatar")).toBeVisible();

  // Default "Friends": Ravi (a friend) sees it, Neha (a stranger) does not.
  await ravi.page.goto(`/people/${asha.username}`);
  await expect(ravi.page.getByTestId("photo-avatar")).toBeVisible();
  await neha.page.goto(`/people/${asha.username}`);
  await expect(neha.page.getByTestId("default-avatar")).toBeVisible();
  await expect(neha.page.getByTestId("photo-avatar")).toHaveCount(0);

  // "Everyone": Neha sees it.
  await asha.page.goto("/settings/privacy#photo");
  await asha.page.getByLabel(/^Everyone/).check();
  await asha.page.getByRole("button", { name: "Save photo setting" }).click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    "Photo setting saved.",
  );
  await neha.page.goto(`/people/${asha.username}`);
  await expect(neha.page.getByTestId("photo-avatar")).toBeVisible();

  // "No one": even Ravi sees the default picture. Open the page afresh so
  // the "saved" notice below is the new one, not the one left from
  // "Everyone" (otherwise Ravi can look before the save lands).
  await asha.page.goto("/settings/privacy#photo");
  await asha.page.getByLabel(/^No one/).check();
  await asha.page.getByRole("button", { name: "Save photo setting" }).click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    "Photo setting saved.",
  );
  await ravi.page.goto(`/people/${asha.username}`);
  await expect(ravi.page.getByTestId("default-avatar")).toBeVisible();

  // A file that is not an image is refused with a clear message.
  await asha.page.goto("/profile?sheet=photo");
  await asha.page.getByLabel("Choose a photo").setInputFiles({
    name: "notes.png",
    mimeType: "image/png",
    buffer: Buffer.from("not really an image"),
  });
  await asha.page.getByRole("button", { name: "Replace photo" }).click();
  await expect(asha.page.getByTestId("photo-notice")).toHaveText(
    /Choose a JPEG, PNG or WebP photo/,
  );

  // Remove it: back to the default picture.
  await asha.page.getByRole("button", { name: "Remove photo" }).click();
  await expect(asha.page.getByTestId("photo-notice")).toHaveText(
    "Photo removed. Everyone sees the default picture.",
  );
  await expect(section.getByTestId("default-avatar")).toBeVisible();
});
