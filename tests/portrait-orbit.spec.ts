import { expect, test } from "@playwright/test";
import { advanceFlight } from "../lib/orbit-physics";
import { cameraZ, orbitAt } from "../lib/portrait-orbit";

test("fast diagonal throws stay inside the corner and depth bounds", () => {
  const walls = { left: -6800, right: 1400, top: -710, bottom: 700 };
  const radius = 90;
  const flight = {
    position: orbitAt(0),
    velocity: { x: -12500, y: -8000, z: 6500 },
    elapsed: 0,
    freeTime: 3.05,
  };
  let settled = false;
  for (let frame = 0; frame < 420 && !settled; frame++) {
    settled = advanceFlight(
      flight,
      walls,
      radius,
      orbitAt((frame * 1000) / 60),
      orbitAt(((frame + 1) * 1000) / 60),
      1 / 60,
    );
    const { x, y, z } = flight.position;
    const distance = (centre: number, edge: number, outward: number) =>
      (outward * (edge - centre - (edge * z) / cameraZ)) /
      Math.hypot(1, edge / cameraZ);
    expect(
      Math.min(
        distance(x, walls.left, -1),
        distance(x, walls.right, 1),
        distance(y, walls.top, -1),
        distance(y, walls.bottom, 1),
      ),
    ).toBeGreaterThanOrEqual(radius - 0.001);
  }
  expect(settled).toBe(true);
});

test("cancelling a drag restores the orbit and a tap tolerates pointer jitter", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const stage = page.locator("[data-orbit-stage]");
  const ball = stage.getByRole("button", {
    name: "Flick the orbiting monogram",
  });
  await expect(page.locator("[data-orbit-shell]")).toHaveAttribute(
    "data-orbit-suspended",
    "false",
  );
  const paths = stage.locator("svg path");
  const original = await paths.evaluateAll((elements) =>
    elements.map((el) => el.getAttribute("d")),
  );
  const box = (await ball.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  if (isMobile) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x - 50, y: y - 50 }],
    });
    await expect(stage).toHaveAttribute("data-toy", "held");
    await session.send("Input.dispatchTouchEvent", {
      type: "touchCancel",
      touchPoints: [],
    });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 50, y - 50);
    await expect(stage).toHaveAttribute("data-toy", "held");
    await ball.evaluate((button) => button.releasePointerCapture(1));
    await page.mouse.up();
  }
  await expect(stage).not.toHaveAttribute("data-toy", /.+/);
  expect(
    await paths.evaluateAll((elements) =>
      elements.map((el) => el.getAttribute("d")),
    ),
  ).toEqual(original);
  const next = (await ball.boundingBox())!;
  const centre = { x: next.x + next.width / 2, y: next.y + next.height / 2 };
  if (isMobile) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [centre],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...centre, x: centre.x + 2 }],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } else {
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    await page.mouse.move(centre.x + 2, centre.y);
    await page.mouse.up();
  }
  await expect(stage).toHaveAttribute("data-toy", "flying");
  await expect
    .poll(async () => {
      const moving = (await ball.boundingBox())!;
      return Math.abs(moving.x + moving.width / 2 - centre.x);
    })
    .toBeGreaterThan(55);
});
test("orbit SVG matches server and browser despite tiny trig differences", async ({
  page,
  request,
}) => {
  const html = await (await request.get("/")).text();
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /hydrat/i.test(message.text())) {
      hydrationErrors.push(message.text());
    }
  });
  await page.addInitScript(() => {
    // Model the last-bit variations seen between Node and browser math engines.
    for (const method of ["sin", "cos"] as const) {
      const original = Math[method];
      Math[method] = (value: number) => original(value) * (1 + Number.EPSILON);
    }
  });
  await page.goto("/");
  await expect(page.locator("[data-orbit-shell]")).toHaveAttribute(
    "data-orbit-suspended",
    "false",
  );
  // A client navigation mounts fresh SVG attributes, allowing comparison even
  // when production React leaves mismatched hydration attributes untouched.
  await page
    .getByRole("link", {
      name: "OnboardHQ",
      exact: true,
    })
    .click();
  await page.waitForURL("**/projects/onboardhq");
  await page
    .getByRole("link", {
      name: "sovanreach in, home",
    })
    .click();
  await expect(
    page.locator('[data-ui~="portrait-orbit-track"] path'),
  ).toHaveCount(96);
  const attributes = await page.evaluate((serverHtml) => {
    const server = new DOMParser().parseFromString(serverHtml, "text/html");
    function dashes(root: Document) {
      return [
        ...root.querySelectorAll('[data-ui~="portrait-orbit-track"] path'),
      ].map((dash) =>
        ["d", "stroke-width", "opacity"].map((name) => dash.getAttribute(name)),
      );
    }
    return {
      server: dashes(server),
      client: dashes(document),
    };
  }, html);
  expect(attributes.client).toEqual(attributes.server);
  expect(hydrationErrors).toEqual([]);
});
test("portrait orbit moves without a pause control", async ({ page }) => {
  await page.emulateMedia({
    reducedMotion: "no-preference",
  });
  await page.goto("/");
  const moon = page.locator('[data-ui~="portrait-moon"]');
  const first = await moon.evaluate((element) => {
    element.getAnimations()[0].currentTime = 3000;
    const { x, y } = element.getBoundingClientRect();
    return {
      x,
      y,
    };
  });
  const second = await moon.evaluate((element) => {
    element.getAnimations()[0].currentTime = 9000;
    const { x, y } = element.getBoundingClientRect();
    return {
      x,
      y,
    };
  });
  expect(Math.hypot(second.x - first.x, second.y - first.y)).toBeGreaterThan(
    30,
  );
  await expect(
    page.getByRole("button", { name: /^(Pause|Play) orbit animation$/ }),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      moon.evaluate((element) => element.getAnimations()[0].playState),
    )
    .toBe("running");
});
test("portrait orbit stays still when reduced motion is requested", async ({
  page,
}) => {
  await page.emulateMedia({
    reducedMotion: "reduce",
  });
  await page.goto("/");
  await expect(page.locator('[data-ui~="portrait-moon"]')).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Flick the orbiting monogram" }),
  ).toBeDisabled();
  expect(
    await page
      .locator('[data-ui~="portrait-moon"]')
      .evaluate((element) => element.getAnimations().length),
  ).toBe(0);
});
test("throwing the monogram stretches the track and returns from the hero edge", async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const ball = page.getByRole("button", {
    name: "Flick the orbiting monogram",
  });
  const stage = page.locator("[data-orbit-stage]");
  await expect(page.locator("[data-orbit-shell]")).toHaveAttribute(
    "data-orbit-suspended",
    "false",
  );
  const track = () =>
    stage
      .locator('[data-ui~="portrait-orbit-track"] path')
      .evaluateAll((paths) => paths.map((p) => p.getAttribute("d")));
  const before = await track();
  const rect = (await ball.boundingBox())!;
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  const edge = await page
    .locator('[data-ui~="hero"]')
    .evaluate((el) => el.getBoundingClientRect().bottom);
  const session = await page.context().newCDPSession(page);
  if (isMobile) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x - 100, y: edge + 30 }],
    });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 100, edge + 30, { steps: 5 });
  }
  await expect(stage).toHaveAttribute("data-toy", "held");
  await expect.poll(track).not.toEqual(before);
  const held = (await ball.boundingBox())!;
  expect(held.y + held.height).toBeCloseTo(edge, 0);
  if (isMobile) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } else {
    await page.mouse.up();
  }
  await expect(stage).toHaveAttribute("data-toy", "flying");
  await expect
    .poll(async () => (await ball.boundingBox())!.y)
    .toBeLessThan(held.y - 15);
  await expect.poll(track).toEqual(before);
  await expect(stage).not.toHaveAttribute("data-toy", "flying", {
    timeout: 8000,
  });
  await expect(ball).toHaveCSS("transform", "none");
});

test("keyboard flicks bounce across the hero and respect live motion changes", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const ball = page.getByRole("button", {
    name: "Flick the orbiting monogram",
  });
  await expect(page.locator("[data-orbit-shell]")).toHaveAttribute(
    "data-orbit-suspended",
    "false",
  );
  await ball.press("Enter");
  await expect(page.locator("[data-orbit-stage]")).toHaveAttribute(
    "data-toy",
    "flying",
  );
  await expect(ball.locator("svg")).toHaveCount(0);
  // A flick traverses the hero and reverses at a wall before capture begins.
  const flight = await ball.evaluate(async (button) => {
    const hero = button.closest("section")!.getBoundingClientRect();
    const xs: number[] = [];
    const layers = new Set<string>();
    const start = performance.now();
    while (performance.now() - start < 1400) {
      const rect = button.getBoundingClientRect();
      layers.add(getComputedStyle(button.parentElement!).zIndex);
      xs.push((rect.x + rect.width / 2 - hero.left) / hero.width);
      await new Promise(requestAnimationFrame);
    }
    return { xs, layers: [...layers] };
  });
  expect(flight.layers).toEqual(expect.arrayContaining(["4", "1"]));
  expect(Math.min(...flight.xs)).toBeLessThan(0.25);
  expect(
    Math.max(...flight.xs.slice(flight.xs.findIndex((x) => x < 0.25))),
  ).toBeGreaterThan(0.45);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(ball).toBeDisabled();
  await expect(ball).toHaveCSS("transform", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(ball).toBeEnabled();
});
test("moving the mouse across a flying sphere leaves its trajectory alone", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop mouse and flight path only");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const ball = page.getByRole("button", {
    name: "Flick the orbiting monogram",
  });
  await expect(page.locator("[data-orbit-shell]")).toHaveAttribute(
    "data-orbit-suspended",
    "false",
  );
  await ball.press("Enter");
  await page.waitForTimeout(320);
  const movement = await ball.evaluate(async (button) => {
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2,
      y = rect.top + rect.height / 2;
    for (const clientX of [x - 60, x + 60]) {
      button.closest("section")!.dispatchEvent(
        new PointerEvent("pointermove", {
          pointerType: "mouse",
          clientX,
          clientY: y,
        }),
      );
    }
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const next = button.getBoundingClientRect();
    return next.left + next.width / 2 - x;
  });
  expect(movement).toBeLessThan(0);
});

test("full portrait orbit stays inside the screen and clear of the hero copy", async ({
  page,
}) => {
  await page.emulateMedia({
    reducedMotion: "no-preference",
  });
  await page.goto("/");
  const positions: number[] = [];
  const sizes: number[] = [];
  for (let second = 0; second < 24; second++) {
    const bounds = await page
      .locator('[data-ui~="portrait-stage"]')
      .evaluate((stage, time) => {
        for (const animation of stage.getAnimations({
          subtree: true,
        })) {
          animation.pause();
          animation.currentTime = time;
        }
        const moon = stage
          .querySelector('[data-ui~="portrait-moon"]')!
          .getBoundingClientRect();
        const copy = document
          .querySelector('[data-ui~="hero-copy"]')!
          .getBoundingClientRect();
        const hero = document
          .querySelector('[data-ui~="hero"]')!
          .getBoundingClientRect();
        return {
          left: moon.left,
          right: moon.right,
          top: moon.top,
          bottom: moon.bottom,
          width: moon.width,
          lowerLimit: innerWidth <= 760 ? copy.top : hero.bottom,
          stageHeight: stage.getBoundingClientRect().height,
          viewportWidth: innerWidth,
          documentWidth: document.documentElement.scrollWidth,
        };
      }, second * 1000);
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(bounds.viewportWidth);
    expect(bounds.documentWidth).toBeLessThanOrEqual(bounds.viewportWidth);
    expect(bounds.bottom).toBeLessThan(bounds.lowerLimit);
    positions.push(bounds.top / bounds.stageHeight);
    sizes.push(bounds.width);
  }
  expect(Math.max(...positions) - Math.min(...positions)).toBeGreaterThan(0.75);
  expect(Math.max(...sizes) / Math.min(...sizes)).toBeGreaterThan(1.9);

  // Depth slows into each turn instead of snapping between linear ramps.
  for (const turn of [2654, 14420]) {
    const widths = await page
      .locator('[data-ui~="portrait-moon"]')
      .evaluate((moon, time) => {
        const animation = moon.getAnimations()[0];
        return [time - 200, time, time + 200].map((sample) => {
          animation.currentTime = sample;
          return moon.getBoundingClientRect().width;
        });
      }, turn);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(0.15);
  }
  const loopWidths = await page
    .locator('[data-ui~="portrait-moon"]')
    .evaluate((moon) => {
      const animation = moon.getAnimations()[0];
      return [23990, 24010].map((time) => {
        animation.currentTime = time;
        return moon.getBoundingClientRect().width;
      });
    });
  expect(Math.abs(loopWidths[0] - loopWidths[1])).toBeLessThan(0.15);
});
test("near pass is faster and trailing dots follow the same motion", async ({
  page,
}) => {
  await page.emulateMedia({
    reducedMotion: "no-preference",
  });
  await page.goto("/");
  const result = await page
    .locator('[data-ui~="portrait-stage"]')
    .evaluate((stage) => {
      for (const animation of stage.getAnimations({
        subtree: true,
      })) {
        animation.pause();
      }
      const moon = stage.querySelector<HTMLElement>(
        '[data-ui~="portrait-moon"]',
      )!;
      function position(element: HTMLElement, time: number) {
        element.getAnimations()[0].currentTime = time;
        const bounds = element.getBoundingClientRect();
        return {
          x: bounds.x + bounds.width / 2,
          y: bounds.y + bounds.height / 2,
        };
      }
      function distance(
        a: {
          x: number;
          y: number;
        },
        b: {
          x: number;
          y: number;
        },
      ) {
        return Math.hypot(a.x - b.x, a.y - b.y);
      }
      const near = distance(position(moon, 2454), position(moon, 2854));
      const far = distance(position(moon, 14220), position(moon, 14620));
      const trails = [
        ...stage.querySelectorAll<HTMLElement>(
          '[data-ui~="portrait-moon-trail"]',
        ),
      ];
      const errors = [6000, 12000, 22000].flatMap((time) =>
        trails.map((trail, index) =>
          distance(
            position(trail, time),
            position(moon, time - (index === 0 ? 720 : 1200)),
          ),
        ),
      );
      return {
        speedRatio: near / far,
        errors,
      };
    });
  expect(result.speedRatio).toBeGreaterThan(1.35);
  expect(result.speedRatio).toBeLessThan(1.65);
  for (const error of result.errors) expect(error).toBeLessThan(0.1);
});
