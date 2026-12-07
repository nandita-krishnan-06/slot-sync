import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const output = "test-results/identity-review";
const url = "http://127.0.0.1:3012/identity";
const pairs = [
  "Fraunces / Manrope",
  "Bodoni Moda / Archivo",
  "Abril Fatface / Anybody",
];
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const coverage = [];

try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 980 },
    reducedMotion: "reduce",
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  await page.goto(url);
  const ready = () =>
    page.evaluate(() => document.fonts.ready.then(() => undefined));

  for (const [index, pair] of pairs.entries()) {
    await page.getByLabel("Pairing").selectOption({ label: pair });
    await ready();
    await page
      .locator(".type-workpiece")
      .screenshot({ path: output + "/type-" + (index + 1) + ".png" });
    const { root } = await cdp.send("DOM.getDocument");
    const selectors = [
      ".type-word",
      ".type-heading h3",
      ".type-numbers",
      ".nav-specimen",
      ".type-agenda",
    ];
    const details = {};
    for (const selector of selectors) {
      const { nodeId } = await cdp.send("DOM.querySelector", {
        nodeId: root.nodeId,
        selector,
      });
      details[selector] = (
        await cdp.send("CSS.getPlatformFontsForNode", { nodeId })
      ).fonts;
    }
    const clock = page.getByTestId("clock-specimen");
    const digitWidths = await clock.evaluate((element) => {
      const probe = element.cloneNode(false);
      probe.style.position = "absolute";
      probe.style.width = "max-content";
      probe.style.margin = "0";
      element.after(probe);
      const widths = Array.from("0123456789", (digit) => {
        probe.textContent = digit;
        return probe.getBoundingClientRect().width;
      });
      probe.remove();
      return widths;
    });
    coverage.push({ pair, details, digitWidths });
  }
  await page.getByLabel("Pairing").selectOption({ label: pairs[0] });
  await ready();
  await page.screenshot({
    path: output + "/identity-light.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Dark mode" }).click();
  await page.screenshot({
    path: output + "/identity-dark.png",
    fullPage: true,
  });
  await page
    .locator(".identity-triptych")
    .nth(1)
    .screenshot({ path: output + "/symbols-colour.png" });
  await page.getByRole("button", { name: "Monochrome", exact: true }).click();
  await page
    .locator(".identity-triptych")
    .nth(1)
    .screenshot({ path: output + "/symbols-monochrome.png" });
  await page.getByRole("button", { name: "Duration view" }).click();
  await page
    .locator(".type-time")
    .screenshot({ path: output + "/duration.png" });
  await page.close();

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await phone.goto(url);
  await phone.evaluate(() => document.fonts.ready.then(() => undefined));
  await phone.getByRole("button", { name: "Dark mode" }).tap();
  await phone.screenshot({
    path: output + "/identity-mobile.png",
    fullPage: true,
  });
  await phone.close();
  await writeFile(
    output + "/fonts-in-use.json",
    JSON.stringify(coverage, null, 2),
  );
} finally {
  await browser.close();
}
