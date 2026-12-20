type Options = {
  button: HTMLButtonElement;
  stage: HTMLElement;
  motion: MediaQueryList;
  signal: AbortSignal;
  capture: (canvas: HTMLCanvasElement) => boolean;
};

type Position = { x: number; y: number; size: number };

function centre(rect: DOMRect): Position {
  return {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
    size: rect.width,
  };
}

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

// Keep a gentle drift after scroll momentum wears off.
const minimumSpeedX = 55;
const minimumSpeedY = 15;

export function connectHeaderBall({
  button,
  stage,
  motion,
  signal,
  capture,
}: Options) {
  const element = document.querySelector<HTMLElement>("[data-header-ball]");
  if (!element) return () => {};
  const ball = element;
  const surface = ball.parentElement!;
  const canvas = ball.querySelector("canvas")!;
  let mode: "orbit" | "enter" | "bounce" | "return" = "orbit";
  let position: Position = { x: 0, y: 0, size: 0 };
  let from = position;
  let vx = 0,
    vy = 0;
  let angle = 0;
  let angularVelocity = 0;
  let frame = 0,
    previous = 0,
    started = 0;
  let returnScroll: number | undefined;
  let lastScroll = window.scrollY,
    lastTime = performance.now();

  function finish() {
    cancelAnimationFrame(frame);
    frame = 0;
    mode = "orbit";
    ball.hidden = true;
    if (stage.dataset.toy === "header") delete stage.dataset.toy;
    button.disabled = motion.matches;
  }

  function schedule() {
    if (frame || document.hidden || mode === "orbit") return;
    previous = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function draw() {
    const { x, y, size } = position;
    ball.style.transform = `translate3d(${x - 24}px,${y - 24}px,0) scale(${size / 48}) rotate(${angle}rad)`;
  }

  function spinFromContact(tangentialSpeed: number, radius: number) {
    // The contacted edge determines which way friction turns the sphere.
    angularVelocity = clamp(
      angularVelocity + (0.8 * tangentialSpeed) / radius,
      -10,
      10,
    );
  }

  function tick(now: number) {
    frame = 0;
    if (mode === "orbit" || document.hidden) return;
    const dt = clamp((now - previous) / 1000, 0, 0.05);
    previous = now;
    const width = surface.clientWidth,
      height = surface.clientHeight;
    const size = Math.min(42, height * 0.52);
    const radius = size / 2 + 4;
    const transferring = mode === "enter" || mode === "return";
    const previousX = position.x;
    const previousY = position.y;
    if (mode === "return") {
      const home = centre(button.getBoundingClientRect());
      const t = clamp((now - started) / 480, 0, 1);
      const mix = t * t * (3 - 2 * t);
      position = {
        x: from.x + (home.x - from.x) * mix,
        y:
          from.y +
          (home.y - from.y) * mix +
          Math.sin(t * Math.PI) *
            Math.min(65, Math.abs(home.x - from.x) * 0.14),
        size: from.size + (home.size - from.size) * mix,
      };
      if (t === 1) return finish();
    } else {
      position.x += vx * dt;
      if (position.x < radius || position.x > width - radius) {
        position.x = clamp(position.x, radius, width - radius);
        const inward = position.x === radius ? 1 : -1;
        vx = inward * Math.abs(vx) * 0.92;
        spinFromContact(inward * vy, size / 2);
      }
      if (mode === "enter") {
        const t = clamp((now - started) / 340, 0, 1);
        const mix = 1 - (1 - t) ** 2;
        position.y = from.y + (radius - from.y) * mix;
        position.size = from.size + (size - from.size) * mix;
        if (t === 1) {
          mode = "bounce";
          vy = Math.abs(vy);
        }
      } else {
        position.size = size;
        position.y += vy * dt;
        if (position.y < radius || position.y > height - radius) {
          position.y = clamp(position.y, radius, height - radius);
          const inward = position.y === radius ? 1 : -1;
          vy = inward * Math.abs(vy) * 0.86;
          spinFromContact(-inward * vx, size / 2);
        }
      }
      vx =
        Math.sign(vx) *
        Math.max(minimumSpeedX, Math.abs(vx) * Math.exp(-1.18 * dt));
      vy =
        Math.sign(vy) *
        Math.max(minimumSpeedY, Math.abs(vy) * Math.exp(-1.35 * dt));
    }
    if (transferring && dt > 0) {
      const travel = position.x - previousX + 0.6 * (position.y - previousY);
      const pullSpin = clamp(travel / (size * dt), -10, 10);
      angularVelocity +=
        (pullSpin - angularVelocity) * (1 - Math.exp(-12 * dt));
    }
    angle = (angle + angularVelocity * dt) % (2 * Math.PI);
    angularVelocity *= Math.exp(-7 * dt);
    draw();
    frame = requestAnimationFrame(tick);
  }

  function scroll() {
    const y = Math.max(0, window.scrollY);
    const delta = y - lastScroll;
    const now = performance.now();
    const speed = (Math.abs(delta) * 1000) / clamp(now - lastTime, 8, 60);
    lastScroll = y;
    lastTime = now;
    if (motion.matches || document.hidden) return;
    if (returnScroll !== undefined) returnScroll = Math.min(returnScroll, y);

    // Wait for enough of the portrait to reappear on the way up. Separate
    // thresholds avoid swapping layers on every small trackpad reversal.
    const portrait = stage.getBoundingClientRect();
    if (
      y < 12 ||
      (delta < 0 &&
        portrait.top + portrait.height * 0.5 > surface.clientHeight + 40)
    ) {
      if (mode !== "orbit" && mode !== "return") {
        mode = "return";
        from = { ...position };
        started = now;
        returnScroll = y;
        schedule();
      }
      return;
    }
    const enterAt = Math.max(32, (returnScroll ?? 0) + 24);
    if (mode === "orbit" && (y < enterAt || delta < 0)) return;
    if (mode === "bounce" && delta === 0) return;
    if (mode === "return" && (delta <= 0 || y < enterAt)) return;
    if (mode === "orbit") {
      position = centre(button.getBoundingClientRect());
      // Recover the last visible position even after a large scroll jump.
      position.y = Math.max(surface.clientHeight / 2, position.y + delta);
      ball.toggleAttribute("data-textured", capture(canvas));
      stage.dataset.toy = "header";
      button.disabled = true;
      ball.hidden = false;
      vx = vy = angle = angularVelocity = 0;
    }
    if (mode !== "bounce" && mode !== "enter") {
      returnScroll = undefined;
      from = { ...position };
      mode = "enter";
      started = now;
      draw();
    }
    const direction =
      Math.sign(vx) || (position.x > surface.clientWidth / 2 ? -1 : 1);
    const impulse = Math.min(900, speed * 0.34);
    vx = direction * Math.max(Math.abs(vx), 60 + impulse);
    vy = (Math.sign(vy) || -1) * Math.max(Math.abs(vy), 28 + impulse * 0.22);
    schedule();
  }

  function visibility() {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else {
      scroll();
      schedule();
    }
  }
  window.addEventListener("scroll", scroll, { passive: true, signal });
  window.addEventListener("resize", schedule, { signal });
  document.addEventListener("visibilitychange", visibility, { signal });
  motion.addEventListener(
    "change",
    () => (motion.matches ? finish() : scroll()),
    { signal },
  );
  scroll();
  return finish;
}
