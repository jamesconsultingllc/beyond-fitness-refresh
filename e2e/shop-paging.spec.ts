import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const cards = (page: Page) => page.locator("article h3");
const pager = (page: Page) => page.getByRole("navigation", { name: "Product pages" });
const pageLink = (page: Page, name: string) => pager(page).getByRole("link", { name, exact: true });
const status = (page: Page) =>
  page
    .getByRole("status")
    .filter({ hasText: /product/i })
    .first();
const heading = (page: Page) => page.getByRole("heading", { name: "Shop products" });

/** Waits for hydration, so clicks are handled by the app rather than reloading the page. */
async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
}

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map(({ id, nodes }) => ({ id, targets: nodes.map((n) => n.target) }))).toEqual(
    [],
  );
}

test("pages through the shop and keeps the page", async ({ page }) => {
  await open(page, "/shop");
  await expect(cards(page)).toHaveCount(9);
  await expect(status(page)).toHaveText("Showing 1 to 9 of 40 products available to browse.");
  await expect(pageLink(page, "Previous page")).toHaveAttribute("aria-disabled", "true");

  await pageLink(page, "Next page").click();
  await expect(page).toHaveURL("/shop?page=2");
  await expect(status(page)).toHaveText("Showing 10 to 18 of 40 products available to browse.");
  await expect(heading(page)).toBeFocused();
  await expect(heading(page)).toBeInViewport();

  await page.reload();
  await expect(cards(page).first()).toContainText("Training Band 10");

  await page.waitForLoadState("networkidle");
  await cards(page).first().getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Training Band 10");
  await page.getByRole("link", { name: "Back to shop" }).click();
  await expect(page).toHaveURL(/\/shop\?page=2#products-heading$/);
  await expect(pageLink(page, "Page 2")).toHaveAttribute("aria-current", "page");

  await pageLink(page, "Page 5").click();
  await expect(cards(page)).toHaveCount(4);
  await page.goBack();
  await expect(cards(page).first()).toContainText("Training Band 10");
  await page.goForward();
  await expect(cards(page)).toHaveCount(4);
});

test("opens a page in a new tab and works from the keyboard", async ({ page, context }) => {
  await open(page, "/shop");
  const opened = context.waitForEvent("page");
  await pageLink(page, "Page 2").click({ modifiers: ["ControlOrMeta"] });
  const tab = await opened;
  await expect(cards(tab).first()).toContainText("Training Band 10");
  await expect(page).toHaveURL("/shop");

  await pageLink(page, "Page 3").focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/shop?page=3");
  await expect(heading(page)).toBeFocused();
});

test("pages a search and goes back to page 1 when it changes", async ({ page }) => {
  await open(page, "/shop?q=band&page=3");
  await expect(status(page)).toHaveText('Showing 19 to 26 of 26 products found for "band".');

  await page.getByRole("searchbox").fill("tee");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL("/shop?q=tee");
  await expect(status(page)).toHaveText('Showing 1 to 9 of 14 products found for "tee".');

  await pageLink(page, "Page 2").click();
  await expect(page).toHaveURL("/shop?q=tee&page=2");
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page).toHaveURL("/shop");

  await pageLink(page, "Page 2").click();
  await expect(page).toHaveURL("/shop?page=2");
  await page.getByRole("radio", { name: "Shirts" }).check();
  await expect(page).toHaveURL("/shop?category=test-2");
  await expect(cards(page)).toHaveCount(9);
});

test("handles wrong page numbers and a failed search", async ({ page }) => {
  await open(page, "/shop?page=nonsense");
  await expect(pageLink(page, "Page 1")).toHaveAttribute("aria-current", "page");
  await open(page, "/shop?page=-3");
  await expect(cards(page).first()).toContainText("Training Band 1");
  await open(page, "/shop?page=500");
  await expect(cards(page)).toHaveCount(4);
  await expect(pageLink(page, "Page 5")).toHaveAttribute("aria-current", "page");

  await open(page, "/shop?q=outage&page=2");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(pager(page)).toHaveCount(0);
  await expectNoViolations(page);
});

for (const width of [1440, 320]) {
  test(`is accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const url of ["/shop", "/shop?page=2", "/shop?q=band&page=3"]) {
      await open(page, url);
      await expect(pager(page)).toBeVisible();
      await expectNoViolations(page);
      for (const control of await pager(page).getByRole("link").all()) {
        const box = (await control.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }
  });
}

test("keeps every page link on screen with text at 200% on a 320px screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await open(page, "/shop?page=3");
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  const controls = await pager(page).getByRole("link").all();
  expect(controls).toHaveLength(7);
  for (const control of controls) {
    const box = (await control.boundingBox())!;
    expect(box.x, await control.innerText()).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, await control.innerText()).toBeLessThanOrEqual(320);
  }
});
