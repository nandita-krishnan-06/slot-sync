import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

const url = "http://127.0.0.1:3012/";
const output = "test-results/material-review";
const modes = [
  { key: "mono", material: "monochrome" },
  { key: "overlap", material: "overlap" },
  { key: "overlap-fill", material: "overlap", controlled: true },
  { key: "seams", material: "seams" },
];
const viewport = { width: 1280, height: 990 };
await mkdir(output, { recursive: true });
const browser = await chromium.launch();

async function choose(page, mode) {
  await page
    .getByLabel("Material", { exact: true })
    .selectOption(mode.material);
  if (mode.material === "overlap") {
    const tuning = page.getByText("Material tuning", { exact: true });
    await tuning.click();
    await page
      .getByLabel("Compositing")
      .selectOption(mode.controlled ? "controlled" : "translucent");
    await tuning.click();
  }
}

function rest(page) {
  return page.waitForFunction(
    () =>
      document.querySelector("[data-testid=field-svg]").dataset.active ===
      "false",
  );
}

try {
  const context = await browser.newContext({
    viewport,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.goto(url);
  for (const theme of ["light", "dark"]) {
    if (theme === "dark")
      await page.getByRole("button", { name: "Dark mode" }).click();
    for (const mode of modes) {
      await choose(page, mode);
      for (const count of [1, 2, 3, 4, 6, 10, 20]) {
        await page.getByLabel("Fixture").selectOption(String(count));
        const file =
          output + "/" + theme + "-" + mode.key + "-" + count + ".png";
        if (count === 3 || count === 20) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: file });
        } else await page.getByTestId("field-svg").screenshot({ path: file });
      }
    }
  }
  await context.close();

  for (const mode of modes) {
    const videoContext = await browser.newContext({
      viewport,
      recordVideo: { dir: output, size: viewport },
    });
    const videoPage = await videoContext.newPage();
    await videoPage.goto(url);
    await choose(videoPage, mode);
    await videoPage.getByLabel("Fixture").selectOption("1");
    await rest(videoPage);
    const arjun = videoPage.getByRole("checkbox", { name: "Arjun Mehta" });
    await arjun.click();
    await rest(videoPage);
    await arjun.click();
    await videoPage.waitForTimeout(155);
    await arjun.click();
    await rest(videoPage);
    await arjun.click();
    await rest(videoPage);
    const stage = await videoPage.getByTestId("field-svg").boundingBox();
    await videoPage.mouse.move(
      stage.x + stage.width * 0.58,
      stage.y + stage.height * 0.48,
    );
    await videoPage.mouse.move(
      stage.x + stage.width * 0.65,
      stage.y + stage.height * 0.43,
      { steps: 12 },
    );
    await videoPage.mouse.move(2, 2);
    await rest(videoPage);
    const video = videoPage.video();
    await videoContext.close();
    await video.saveAs(output + "/" + mode.key + ".webm");
    await video.delete();
  }

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const phone = await mobile.newPage();
  await phone.goto(url);
  await phone.getByRole("button", { name: "Dark mode" }).tap();
  await choose(phone, modes[1]);
  await phone.getByLabel("Fixture").selectOption("20");
  await phone.evaluate(() => window.scrollTo(0, 0));
  await phone.screenshot({
    path: output + "/mobile-overlap.png",
    fullPage: true,
  });
  await mobile.close();
} finally {
  await browser.close();
}
