import { expect, test, type Page } from "@playwright/test";
async function scroll(page: Page, top: number) {
  await page.evaluate(async (y) => {
    scrollTo({
      top: y,
      behavior: "instant",
    });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
  }, top);
}
test("header stays full-width while scrolling and the name returns to the top", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const header = page.locator('[data-ui~="site-header"]');
  const surface = page.locator('[data-ui~="header-surface"]');
  const brand = header.getByRole("link", {
    name: "sovanreach in, home",
  });
  const initial = (await surface.boundingBox())!;
  expect(Math.round(initial.width)).toBe(page.viewportSize()!.width);
  await expect(brand).toBeVisible();
  await expect(page.locator('[data-ui~="brand"]')).toHaveText("sovanreach in.");
  const resume = page.locator(
    '[data-ui~="header-utilities"] [data-ui~="nav-resume"]',
  );
  await expect(resume).toHaveAttribute("href", "/Sovanreach_In_Resume.pdf");
  await expect(resume).toHaveAttribute("download", "");
  for (const top of [100, 650, 200, 900]) {
    await scroll(page, top);
    await expect(brand).toBeVisible();
    expect(await surface.boundingBox()).toEqual(initial);
    expect(await surface.evaluate((el) => el.getAnimations().length)).toBe(0);
  }
  // Use the actual sticky control without automation scrolling it first.
  const bounds = (await brand.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  if (testInfo.project.name === "mobile") await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(page).toHaveURL("/#top");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(brand).toBeVisible();
});
test("scrolling during a throw carries the ball behind the links, then back to orbit", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const ball = page.getByRole("button", {
    name: "Flick the orbiting monogram",
  });
  const headerBall = page.locator("[data-header-ball]");
  await expect(page.locator("[data-orbit-stage] canvas")).toHaveAttribute(
    "data-render-state",
    "running",
  );
  await ball.press("Enter");
  await expect(page.locator("[data-orbit-stage]")).toHaveAttribute(
    "data-toy",
    "flying",
  );
  await scroll(page, 860);
  await expect(headerBall).toBeVisible();
  await expect(headerBall).toHaveAttribute("data-textured", "");
  await expect(headerBall).toHaveCSS("pointer-events", "none");
  await expect(page.locator("[data-orbit-stage]")).toHaveAttribute(
    "data-toy",
    "header",
  );
  await expect(page.locator("[data-orbit-stage] button")).toBeHidden();
  await page.waitForTimeout(380);
  const travel = await headerBall.evaluate(async (el) => {
    const bounds = el.parentElement!.getBoundingClientRect();
    const positions: number[] = [];
    const started = performance.now();
    while (performance.now() - started < 450) {
      const rect = el.getBoundingClientRect();
      const y = rect.y + rect.height / 2;
      if (y < bounds.top || y > bounds.bottom)
        throw Error("Ball escaped header");
      positions.push(rect.x + rect.width / 2);
      await new Promise(requestAnimationFrame);
    }
    return Math.max(...positions) - Math.min(...positions);
  });
  expect(travel).toBeGreaterThan(65);
  await page.getByRole("link", { name: "sovanreach in, home" }).click();
  await expect(headerBall).toBeHidden();
  await expect(ball).toBeEnabled();
  await expect(ball).toBeVisible();
  await expect(page.locator("[data-orbit-stage] canvas")).toHaveAttribute(
    "data-render-state",
    "running",
  );
});

test("the header ball gains speed on faster scrolls and respects reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const ball = page.locator("[data-header-ball]");
  await expect(page.locator("[data-orbit-shell]")).toHaveAttribute(
    "data-orbit-suspended",
    "false",
  );
  await scroll(page, 32);
  await page.waitForTimeout(650);
  const speed = () =>
    ball.evaluate(async (el) => {
      let last = el.getBoundingClientRect();
      const start = performance.now();
      let distance = 0;
      while (performance.now() - start < 220) {
        await new Promise(requestAnimationFrame);
        const rect = el.getBoundingClientRect();
        distance += Math.abs(
          rect.left + rect.width / 2 - last.left - last.width / 2,
        );
        last = rect;
      }
      return distance / (performance.now() - start);
    });
  const slow = await speed();
  expect(slow).toBeGreaterThan(0);
  await scroll(page, 1300);
  expect(await speed()).toBeGreaterThan(slow * 1.5);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(ball).toBeHidden();
  await scroll(page, 2000);
  await expect(ball).toBeHidden();
});

test("small scroll reversals do not interrupt the ball returning to orbit", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const headerBall = page.locator("[data-header-ball]");
  await expect(page.locator("[data-orbit-shell]")).toHaveAttribute(
    "data-orbit-suspended",
    "false",
  );
  await scroll(page, 900);
  await expect(headerBall).toBeVisible();
  await scroll(page, 100);
  await scroll(page, 104);
  await expect(headerBall).toBeHidden();
  await scroll(page, 108);
  await expect(headerBall).toBeHidden();
  await scroll(page, 180);
  await expect(headerBall).toBeVisible();
});

test("the navbar ball turns during the pull and keeps turning at later bounces", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const ball = page.locator("[data-header-ball]");
  await expect(page.locator("[data-orbit-shell]")).toHaveAttribute(
    "data-orbit-suspended",
    "false",
  );
  await scroll(page, 860);
  await expect(ball).toBeVisible();
  const sample = (duration: number) =>
    ball.evaluate(async (element, duration) => {
      const positions = [];
      let previousAngle: number | undefined;
      let rotation = 0;
      const start = performance.now();
      while (performance.now() - start < duration) {
        const transform = new DOMMatrixReadOnly(
          getComputedStyle(element).transform,
        );
        const angle = Math.atan2(transform.b, transform.a);
        if (previousAngle !== undefined) {
          const difference = angle - previousAngle;
          rotation += Math.abs(
            Math.atan2(Math.sin(difference), Math.cos(difference)),
          );
        }
        previousAngle = angle;
        positions.push(transform.m41);
        await new Promise(requestAnimationFrame);
      }
      return {
        rotation,
        travel: Math.max(...positions) - Math.min(...positions),
      };
    }, duration);
  expect((await sample(190)).rotation).toBeGreaterThan(0.15);
  // Let the initial boost and spin fade, then sample at least one bounce.
  await page.waitForTimeout(5200);
  const drift = await sample(2200);
  expect(drift.travel).toBeGreaterThan(45);
  expect(drift.rotation).toBeGreaterThan(0.08);
  await scroll(page, 0);
  expect((await sample(190)).rotation).toBeGreaterThan(0.15);
  await expect(ball).toBeHidden();
});

test("case studies and homepage anchors keep the same header", async ({
  page,
}) => {
  await page.goto("/projects/onboardhq");
  const brand = page.getByRole("link", {
    name: "sovanreach in, home",
  });
  await expect(brand).toBeVisible();
  await brand.click();
  await expect(page).toHaveURL("/");
  await expect(brand).toBeVisible();
  await page.goto("/#work");
  await expect(brand).toBeVisible();
  await page.reload();
  await expect(brand).toBeVisible();
});
test("full name and controls fit a narrow phone", async ({ page }) => {
  await page.setViewportSize({
    width: 320,
    height: 844,
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const name = (await page.locator('[data-ui~="brand"]').boundingBox())!;
  const link = (await page.locator('[data-ui~="brand-link"]').boundingBox())!;
  const controls = (await page
    .locator('[data-ui~="header-actions"]')
    .boundingBox())!;
  expect(link.width).toBeGreaterThanOrEqual(name.width - 1);
  expect(name.x + name.width + 4).toBeLessThanOrEqual(controls.x);
  await expect(page.locator('[data-ui~="nav-resume"]')).toBeVisible();
  await expect(page.locator('[data-ui~="theme-toggle"]')).toBeVisible();
});
test("mobile menu remains usable and restores focus on Escape", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "Mobile menu only");
  await page.goto("/");
  const toggle = page.getByRole("button", {
    name: "Open navigation",
  });
  await toggle.click();
  const nav = page.getByRole("navigation", {
    name: "Primary navigation",
  });
  await expect(nav).toBeVisible();
  const bounds = (await nav.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await expect(toggle).toBeFocused();
  await toggle.click();
  await nav
    .getByRole("link", {
      name: "Contact",
      exact: true,
    })
    .click();
  await expect(page).toHaveURL("/#contact");
  await expect(page.locator("#contact h2")).toBeInViewport();
  await expect(
    page.getByRole("link", {
      name: "sovanreach in, home",
    }),
  ).toBeVisible();
});
