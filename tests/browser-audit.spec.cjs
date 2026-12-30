const { test, expect } = require("@playwright/test");

const baseURL = process.env.BASE_URL || "https://fyvstaz.github.io/EliteTipsBetResearch/";

test.beforeEach(async ({ page }) => {
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".platform-primary-nav")).toBeVisible({ timeout: 20000 });
  await expect(page.locator("#platformOverview")).toBeVisible();
});

test("workspace routes render and preserve the two-domain boundary", async ({ page }) => {
  await page.locator('.platform-nav-item[data-route="analytics"]').click();
  await expect(page.locator("#analyticsWorkspace")).toBeVisible();
  await expect(page.locator("#platformOverview")).toBeHidden();

  await page.locator('.platform-nav-item[data-route="engine"]').click();
  await expect(page.locator("#engineWorkspace")).toBeVisible();
  await expect(page.locator("#categoryNav")).toBeHidden();

  await page.locator('.platform-nav-item[data-route="predictions"]').click();
  await expect(page.locator("#categoryNav")).toBeVisible();
  await expect(page.locator(".page-heading")).toBeVisible();
  await expect(page.locator("#predictionList")).toBeVisible();
  await expect(page.locator('.source-btn[data-source="elite"]')).toHaveAttribute("aria-pressed", "true");
});

test("prediction controls respond: categories, source, layouts, periods, and search", async ({ page }) => {
  await page.locator('.platform-nav-item[data-route="predictions"]').click();

  await page.locator('#categoryNav [data-category="Football"]').click();
  await expect(page.locator("#pageTitle")).toHaveText("Football");

  await page.locator('.view-btn[data-view="card"]').click();
  await expect(page.locator('.view-btn[data-view="card"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('.view-btn[data-view="detail"]').click();
  await expect(page.locator('.view-btn[data-view="detail"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('.view-btn[data-view="list"]').click();
  await expect(page.locator('.view-btn[data-view="list"]')).toHaveAttribute("aria-pressed", "true");

  await page.locator('.mode-btn:has-text("History")').click();
  await expect(page.locator('.mode-btn:has-text("History")')).toHaveAttribute("aria-pressed", "true");
  await page.locator('.mode-btn:has-text("Previous Day Results")').click();
  await expect(page.locator('.mode-btn:has-text("Previous Day Results")')).toHaveAttribute("aria-pressed", "true");
  await page.locator('.mode-btn:has-text("Today\'s tips")').click();

  await page.locator('.source-btn[data-source="engine"]').click();
  await expect(page.locator('.source-btn[data-source="engine"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#modelProfileWrap")).toBeVisible();
  await expect(page.locator('#categoryNav [data-category]')).toHaveCount(5);

  await page.locator("#searchInput").fill("__browser_qa_no_match__");
  await expect(page.locator("#visibleCount")).toHaveText("0 PICKS");
  await page.locator("#searchInput").fill("");
});

test("accumulator tray opens and closes without adding an ineligible selection", async ({ page }) => {
  await page.locator('.platform-nav-item[data-route="predictions"]').click();
  const toggle = page.locator("#slipToggle");
  await toggle.click();
  await expect(page.locator("#slipPanel")).toBeVisible();
  await expect(page.locator("#slipLegs .slip-empty")).toBeVisible();
  await expect(page.locator("#copySlipBtn")).toBeDisabled();
  await expect(page.locator("#clearSlipBtn")).toBeDisabled();
  await toggle.click();
  await expect(page.locator("#slipPanel")).toBeHidden();
});

test("mobile layout keeps core navigation and controls within the viewport", async ({ page }, testInfo) => {
  await page.locator('.platform-nav-item[data-route="predictions"]').click();
  await expect(page.locator("#pageTitle")).toBeVisible();
  await expect(page.locator("#searchInput")).toBeVisible();

  const metrics = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
    horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
  }));
  await testInfo.attach("viewport-metrics.json", {
    body: Buffer.from(JSON.stringify(metrics, null, 2)),
    contentType: "application/json"
  });
  expect(metrics.horizontalOverflow, JSON.stringify(metrics)).toBe(false);
});


test("published page applies the baby-blue light theme at desktop and mobile widths", async ({ page }) => {
  await page.locator('.platform-nav-item[data-route="predictions"]').click();
  const desktop = await page.evaluate(() => ({
    scheme: getComputedStyle(document.documentElement).colorScheme,
    background: getComputedStyle(document.body).backgroundImage,
    sidebar: getComputedStyle(document.querySelector(".sidebar")).backgroundImage,
    themeColor: document.querySelector('meta[name="theme-color"]')?.content
  }));
  expect(desktop.scheme).toBe("light");
  expect(desktop.background).toContain("linear-gradient");
  expect(desktop.sidebar).toContain("linear-gradient");
  expect(desktop.themeColor).toBe("#b9ddf3");
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileSidebar = await page.locator(".sidebar").evaluate(el => getComputedStyle(el).backgroundImage);
  expect(mobileSidebar).toContain("linear-gradient");
  expect(mobileSidebar).not.toContain("16, 38, 58");
});


test("Previous Day Results contains only settled Low Risk Tips from the previous Lagos calendar day", async ({ page }) => {
  await page.locator('.platform-nav-item[data-route="predictions"]').click();
  await page.locator('#categoryNav .nav-item[data-category="Low Risk Tips"]').click();
  await page.locator('.mode-btn[data-results-only="true"]').click();

  const expectedDate = await page.evaluate(() => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date());
    const p = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const previous = new Date(`${p.year}-${p.month}-${p.day}T12:00:00Z`);
    previous.setUTCDate(previous.getUTCDate() - 1);
    const localDate = new Date(previous.getUTCFullYear(), previous.getUTCMonth(), previous.getUTCDate());
    return localDate.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
  });

  const rows = page.locator("#predictionList .prediction-list-row");
  await expect(rows.first()).toBeVisible({ timeout: 15000 });
  const rendered = await rows.evaluateAll(nodes => nodes.map(node => ({
    outcome: node.querySelector(".outcome-badge")?.className || "",
    date: node.querySelector(".list-meta")?.textContent || ""
  })));
  expect(rendered.length).toBeGreaterThan(0);
  expect(rendered.every(row => /outcome-(won|lost|void)/.test(row.outcome))).toBe(true);
  expect(rendered.every(row => row.date.includes(expectedDate))).toBe(true);
});


test("Previous Day Results contains only settled Low Risk Tips from the previous Lagos calendar day", async ({ page }) => {
  await page.locator('.platform-nav-item[data-route="predictions"]').click();
  await page.locator('#categoryNav .nav-item[data-category="Low Risk Tips"]').click();
  await page.locator('.mode-btn[data-results-only="true"]').click();

  const expectedDate = await page.evaluate(() => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date());
    const p = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const previous = new Date(`${p.year}-${p.month}-${p.day}T12:00:00Z`);
    previous.setUTCDate(previous.getUTCDate() - 1);
    const localDate = new Date(previous.getUTCFullYear(), previous.getUTCMonth(), previous.getUTCDate());
    return localDate.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
  });

  const rows = page.locator("#predictionList .prediction-list-row");
  await expect(rows.first()).toBeVisible({ timeout: 15000 });
  const rendered = await rows.evaluateAll(nodes => nodes.map(node => ({
    outcome: node.querySelector(".outcome-badge")?.className || "",
    date: node.querySelector(".list-meta")?.textContent || ""
  })));
  expect(rendered.length).toBeGreaterThan(0);
  expect(rendered.every(row => /outcome-(won|lost|void)/.test(row.outcome))).toBe(true);
  expect(rendered.every(row => row.date.includes(expectedDate))).toBe(true);
});
