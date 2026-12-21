import { expect, test, type Page } from "@playwright/test";
async function countDraws(page: Page) {
  return page.evaluate(() =>
    Number(document.documentElement.dataset.testSphereDraws || 0),
  );
}
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({
    reducedMotion: "no-preference",
  });
  await page.addInitScript(() => {
    const original = WebGL2RenderingContext.prototype.drawElements;
    let draws = 0;
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      if (
        this.canvas instanceof HTMLCanvasElement &&
        this.canvas.closest('[data-ui~="monogram-sphere"]')
      ) {
        document.documentElement.dataset.testSphereDraws = String(++draws);
      }
      return original.apply(this, args);
    };
  });
});
test("the sphere spins under orthographic projection", async ({ page }) => {
  await page.addInitScript(() => {
    // Inspect the actual uniforms sent to the GPU, independent of DOM sizing.
    const gl = WebGL2RenderingContext.prototype;
    const get = gl.getUniformLocation;
    const matrix = gl.uniformMatrix4fv;
    const names = new WeakMap<WebGLUniformLocation, string>();
    gl.getUniformLocation = function (program, name) {
      const location = get.call(this, program, name);
      if (location) names.set(location, name);
      return location;
    };
    gl.uniformMatrix4fv = function (location, transpose, data, ...rest) {
      if (location && this.canvas instanceof HTMLCanvasElement) {
        const name = names.get(location);
        const values = Array.from(data);
        if (name === "projectionMatrix")
          this.canvas.dataset.projectionDivide = String(values[11]);
        if (name === "modelViewMatrix") {
          this.canvas.dataset.distance = String(-values[14]);
          this.canvas.dataset.turn = String(values[0]);
        }
      }
      return matrix.call(this, location, transpose, data, ...rest);
    };
  });
  await page.goto("/");
  const canvas = page.locator('[data-ui~="monogram-sphere"] canvas');
  await expect(canvas).toHaveAttribute("data-projection-divide", "0", {
    timeout: 20000,
  });
  await expect(canvas).toHaveAttribute("data-distance", "2");
  const turn = await canvas.getAttribute("data-turn");
  await page
    .getByRole("button", { name: "Flick the orbiting monogram" })
    .press("Enter");
  await expect.poll(() => canvas.getAttribute("data-turn")).not.toBe(turn);
  await expect(canvas).toHaveAttribute("data-distance", "2");
});

test("sphere spin has bounded rendering cost and pauses when inactive", async ({
  page,
}) => {
  await page.goto("/");
  const canvas = page.locator('[data-ui~="monogram-sphere"] canvas');
  await expect(canvas).toHaveAttribute("data-render-state", "running", {
    timeout: 20000,
  });
  await expect(canvas).toHaveAttribute("data-draw-calls", "1");
  await expect(canvas).toHaveAttribute("data-triangles", "1472");
  expect(
    await canvas.evaluate((element: HTMLCanvasElement) =>
      Math.max(element.width, element.height),
    ),
  ).toBeLessThanOrEqual(160);
  const before = await countDraws(page);
  const started = Date.now();
  const moon = page.locator('[data-ui~="portrait-moon"]');
  const firstPosition = await moon.boundingBox();
  await page.waitForTimeout(1000);
  const draws = (await countDraws(page)) - before;
  expect(draws).toBeGreaterThan(0);
  expect(draws).toBeLessThanOrEqual(
    Math.ceil(((Date.now() - started) * 30) / 1000) + 2,
  );
  const nextPosition = await moon.boundingBox();
  expect(
    Math.hypot(
      nextPosition!.x - firstPosition!.x,
      nextPosition!.y - firstPosition!.y,
    ),
  ).toBeGreaterThan(2);
  expect(
    await page
      .locator('[data-ui~="monogram-sphere"]')
      .evaluate((element) => element.getAnimations().length),
  ).toBe(0);
  await page.locator("#contact").scrollIntoViewIfNeeded();
  await expect(
    page.locator('[data-ui~="portrait-orbit-shell"]'),
  ).toHaveAttribute("data-orbit-suspended", "true");
  const offscreenDraws = await countDraws(page);
  await expect(canvas).toHaveAttribute("data-render-state", "idle");
  await page.waitForTimeout(200);
  expect(await countDraws(page)).toBe(offscreenDraws);
  await page.locator('[data-ui~="hero"]').scrollIntoViewIfNeeded();
  await expect(
    page.locator('[data-ui~="portrait-orbit-shell"]'),
  ).toHaveAttribute("data-orbit-suspended", "false");

  // Exercise the visibility-change handler without depending on headless tab focus.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(
    page.locator('[data-ui~="portrait-orbit-shell"]'),
  ).toHaveAttribute("data-orbit-suspended", "true");
  const hiddenDraws = await countDraws(page);
  await expect(canvas).toHaveAttribute("data-render-state", "idle");
  await page.waitForTimeout(200);
  expect(await countDraws(page)).toBe(hiddenDraws);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(
    page.locator('[data-ui~="portrait-orbit-shell"]'),
  ).toHaveAttribute("data-orbit-suspended", "false");
});
test("the navbar snapshot follows theme changes without continuous WebGL draws", async ({
  page,
}) => {
  await page.goto("/");
  const canvas = page.locator("[data-orbit-stage] canvas");
  await expect(canvas).toHaveAttribute("data-render-state", "running", {
    timeout: 20000,
  });
  await page.evaluate(() => scrollTo({ top: 100, behavior: "instant" }));
  const header = page.locator("[data-header-ball]");
  await expect(header).toHaveAttribute("data-textured", "");
  await expect(page.locator("[data-orbit-shell]")).toHaveAttribute(
    "data-orbit-suspended",
    "false",
  );
  await expect(canvas).toHaveAttribute("data-render-state", "idle");
  const idleDraws = await countDraws(page);
  await page.waitForTimeout(250);
  expect(await countDraws(page)).toBe(idleDraws);
  const colour = () =>
    header
      .locator("canvas")
      .evaluate(
        (el: HTMLCanvasElement) =>
          el.getContext("2d")!.getImageData(64, 30, 1, 1).data[0],
      );
  const before = await colour();
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect.poll(colour).not.toBe(before);
  await expect(canvas).toHaveAttribute("data-render-state", "idle");
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await expect(header).toBeHidden();
  await expect(canvas).toHaveAttribute("data-render-state", "running");
});

test("sphere uses the static fallback for reduced motion and follows live changes", async ({
  page,
}) => {
  await page.emulateMedia({
    reducedMotion: "reduce",
  });
  await page.goto("/");
  const host = page.locator('[data-ui~="monogram-sphere"]');
  await expect(host).toHaveAttribute("data-sphere-state", "fallback");
  await expect(host.locator("canvas")).toHaveCount(0);
  await expect(
    host.locator('[data-ui~="monogram-sphere-fallback"]'),
  ).toBeVisible();
  expect(await host.evaluate((element) => element.getAnimations().length)).toBe(
    0,
  );
  await page.emulateMedia({
    reducedMotion: "no-preference",
  });
  await expect(host).toHaveAttribute("data-sphere-state", "ready", {
    timeout: 20000,
  });
  const canvas = host.locator("canvas");
  await expect(canvas).toHaveAttribute("data-render-state", "running");
  await page.emulateMedia({
    reducedMotion: "reduce",
  });
  await expect(canvas).toBeHidden();
  await expect(canvas).toHaveAttribute("data-render-state", "idle");
  await expect(
    host.locator('[data-ui~="monogram-sphere-fallback"]'),
  ).toBeVisible();
});
test("sphere falls back when WebGL is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...args: unknown[]
    ) {
      if (type === "webgl2") {
        document.documentElement.dataset.testWebglAttempted = "true";
        return null;
      }
      return Reflect.apply(original, this, [type, ...args]);
    } as typeof original;
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute(
    "data-test-webgl-attempted",
    "true",
    {
      timeout: 20000,
    },
  );
  await expect(page.locator('[data-ui~="monogram-sphere"]')).toHaveAttribute(
    "data-sphere-state",
    "fallback",
  );
  await expect(page.locator('[data-ui~="monogram-sphere"] canvas')).toHaveCount(
    0,
  );
  await expect(
    page.locator('[data-ui~="monogram-sphere-fallback"]'),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("sphere releases a lost context and can be recreated after navigation", async ({
  page,
}) => {
  await page.goto("/");
  const host = page.locator('[data-ui~="monogram-sphere"]');
  await expect(host).toHaveAttribute("data-sphere-state", "ready", {
    timeout: 20000,
  });
  const supported = await host
    .locator("canvas")
    .evaluate((canvas: HTMLCanvasElement) => {
      const extension = canvas
        .getContext("webgl2")
        ?.getExtension("WEBGL_lose_context");
      extension?.loseContext();
      return Boolean(extension);
    });
  expect(supported).toBe(true);
  await expect(host).toHaveAttribute("data-sphere-state", "fallback");
  await expect(host.locator("canvas")).toHaveCount(0);
  await page
    .getByRole("link", {
      name: "OnboardHQ",
      exact: true,
    })
    .click();
  await page
    .getByRole("link", {
      name: "sovanreach in, home",
      exact: true,
    })
    .click();
  await page.locator('[data-ui~="hero"]').scrollIntoViewIfNeeded();
  await expect(host).toHaveAttribute("data-sphere-state", "ready", {
    timeout: 20000,
  });
  await expect(host.locator("canvas")).toHaveCount(1);
});
