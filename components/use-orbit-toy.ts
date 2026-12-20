import { useEffect, useRef } from "react";

// Pull both ends of each nearby dash towards the grab point, in SVG units.
// The two halves share a coordinate system even though the portrait splits them.
function stretchTrack(stage: HTMLElement, x: number, y: number) {
  const tracks = stage.querySelectorAll<SVGSVGElement>(":scope > svg");
  const inverse = tracks[0].getScreenCTM()!.inverse();
  const centre = new DOMPoint(x, y).matrixTransform(inverse);
  function weight(point: DOMPoint) {
    const distance = Math.hypot(point.x - centre.x, point.y - centre.y);
    return Math.max(0, 1 - (distance / 460) ** 2) ** 2;
  }
  const dashes: ((dx: number, dy: number) => void)[] = [];
  for (const track of tracks) {
    for (const path of track.querySelectorAll("path")) {
      const a = path.getPointAtLength(0);
      const b = path.getPointAtLength(path.getTotalLength());
      const start = weight(a);
      const end = weight(b);
      if (!start && !end) continue;
      const original = path.getAttribute("d")!;
      dashes.push((dx, dy) => {
        path.setAttribute(
          "d",
          dx || dy
            ? `M${a.x + dx * start} ${a.y + dy * start}L${b.x + dx * end} ${b.y + dy * end}`
            : original,
        );
      });
    }
  }
  return (dx: number, dy: number) => {
    const delta = new DOMPoint(dx, dy, 0, 0).matrixTransform(inverse);
    for (const move of dashes) move(delta.x, delta.y);
  };
}

export function useOrbitToy() {
  const ball = useRef<HTMLButtonElement>(null);
  const roll = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const button = ball.current!;
    const anchor = button.parentElement!;
    const stage = button.closest<HTMLElement>("[data-orbit-stage]")!;
    const shell = stage.closest<HTMLElement>("[data-orbit-shell]")!;
    const hero = stage.closest("section")!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let pointer: number | undefined;
    let stretch: ReturnType<typeof stretchTrack> | undefined;
    let grabX = 0,
      grabY = 0,
      lastMove = 0;
    let x = 0,
      y = 0,
      vx = 0,
      vy = 0;
    let dragged = false;

    function reset() {
      cancelAnimationFrame(frame);
      if (pointer !== undefined && button.hasPointerCapture(pointer)) {
        button.releasePointerCapture(pointer);
      }
      pointer = undefined;
      stretch?.(0, 0);
      stretch = undefined;
      delete stage.dataset.toy;
      button.style.removeProperty("transform");
      x = y = vx = vy = 0;
      roll.current = { x: 0, y: 0 };
    }

    // Keep the CSS orbit as a moving anchor. All physics uses screen pixels,
    // compensating for the anchor's depth scale only at the point of drawing.
    function place(
      dx: number,
      dy: number,
      rect = anchor.getBoundingClientRect(),
    ) {
      const bounds = hero.getBoundingClientRect();
      const scale = rect.width / anchor.offsetWidth;
      x = Math.max(
        Math.min(0, bounds.left - rect.left),
        Math.min(dx, Math.max(0, bounds.right - rect.right)),
      );
      y = Math.max(
        Math.min(0, bounds.top - rect.top),
        Math.min(dy, Math.max(0, bounds.bottom - rect.bottom)),
      );
      button.style.transform = `translate(${x / scale}px, ${y / scale}px)`;
      roll.current.x = -y / rect.width;
      roll.current.y = x / rect.width;
    }

    function launch(flick: boolean) {
      cancelAnimationFrame(frame);
      button.dataset.played = "";
      stage.dataset.toy = "flying";
      const bounds = hero.getBoundingClientRect();
      const speed = Math.min(1650, Math.max(800, bounds.width * 1.3));
      if (flick) {
        const rect = button.getBoundingClientRect();
        vx = (rect.left < bounds.left + bounds.width / 2 ? 1 : -1) * speed;
        vy = (rect.top < bounds.top + bounds.height / 2 ? 1 : -1) * 920;
      } else if (Math.hypot(vx, vy) < 250) {
        // A slow pull stores energy in the stretched track.
        const impulse = Math.min(6, speed / Math.hypot(x, y));
        vx = -x * impulse;
        vy = -y * impulse;
      }
      const limit = Math.min(1, (speed * 1.65) / Math.hypot(vx, vy));
      vx *= limit;
      vy *= limit;
      const pullX = x,
        pullY = y;
      const start = performance.now();
      let previous = start;
      let elapsed = 0;
      let lastAnchor = anchor.getBoundingClientRect();
      function step(now: number) {
        if (shell.dataset.orbitSuspended === "true") return reset();
        const dt = Math.max(0, Math.min(0.04, (now - previous) / 1000));
        previous = now;
        elapsed += dt;
        // Fly independently for the first few bounces. Gradually pick up the
        // orbit's velocity, curving into it with a small tangential force.
        const capture = Math.max(0, Math.min(1, (elapsed - 1.45) / 0.55));
        const drag = 0.18 + 10 * capture;
        vx -= (drag * vx + capture * (30 * x - 12 * y)) * dt;
        vy -= (drag * vy + capture * (30 * y + 12 * x)) * dt;
        const rect = anchor.getBoundingClientRect();
        const driftX =
          rect.left - lastAnchor.left + (rect.width - lastAnchor.width) / 2;
        const driftY =
          rect.top - lastAnchor.top + (rect.height - lastAnchor.height) / 2;
        lastAnchor = rect;
        const nextX = x + vx * dt - driftX * (1 - capture);
        const nextY = y + vy * dt - driftY * (1 - capture);
        place(nextX, nextY, rect);
        // The moving anchor can push a ball against an edge even when it
        // is already heading back inwards. Only reflect outward velocity.
        if ((nextX - x) * vx > 0) vx *= -0.86;
        if ((nextY - y) * vy > 0) vy *= -0.86;
        if (stretch) {
          const remaining = Math.max(0, 1 - (now - start) / 240) ** 3;
          stretch(pullX * remaining, pullY * remaining);
          if (!remaining) stretch = undefined;
        }
        if (Math.hypot(x, y) < 0.5 && Math.hypot(vx, vy) < 4) reset();
        else frame = requestAnimationFrame(step);
      }
      frame = requestAnimationFrame(step);
    }

    function down(event: PointerEvent) {
      if (
        !event.isPrimary ||
        event.button !== 0 ||
        pointer !== undefined ||
        button.disabled
      )
        return;
      event.preventDefault();
      cancelAnimationFrame(frame);
      pointer = event.pointerId;
      button.setPointerCapture(pointer);
      button.dataset.played = "";
      stage.dataset.toy = "held";
      const rect = anchor.getBoundingClientRect();
      const cx = rect.left + rect.width / 2,
        cy = rect.top + rect.height / 2;
      stretch?.(0, 0);
      stretch = stretchTrack(stage, cx, cy);
      stretch(x, y);
      grabX = event.clientX - cx - x;
      grabY = event.clientY - cy - y;
      vx = vy = 0;
      dragged = false;
      lastMove = event.timeStamp;
    }

    function move(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      const rect = anchor.getBoundingClientRect();
      const oldX = x,
        oldY = y;
      place(
        event.clientX - grabX - rect.left - rect.width / 2,
        event.clientY - grabY - rect.top - rect.height / 2,
        rect,
      );
      stretch?.(x, y);
      const dt = Math.max(8, event.timeStamp - lastMove) / 1000;
      vx = vx * 0.4 + (0.6 * (x - oldX)) / dt;
      vy = vy * 0.4 + (0.6 * (y - oldY)) / dt;
      lastMove = event.timeStamp;
      dragged ||= Math.hypot(x, y) > 4;
    }

    function up(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      pointer = undefined;
      if (event.timeStamp - lastMove > 90) vx = vy = 0;
      launch(!dragged && event.type === "pointerup");
    }
    function click(event: MouseEvent) {
      if (event.detail === 0 && pointer === undefined) launch(true);
    }
    function syncMotion() {
      button.disabled = motion.matches;
      if (button.disabled || document.hidden) reset();
    }
    syncMotion();
    const events = new AbortController();
    const { signal } = events;
    button.addEventListener("pointerdown", down, { signal });
    button.addEventListener("pointermove", move, { signal });
    button.addEventListener("pointerup", up, { signal });
    button.addEventListener("pointercancel", up, { signal });
    button.addEventListener("lostpointercapture", up, { signal });
    button.addEventListener("click", click, { signal });
    motion.addEventListener("change", syncMotion, { signal });
    document.addEventListener("visibilitychange", syncMotion, { signal });
    return () => {
      events.abort();
      reset();
    };
  }, []);

  return { ball, roll };
}
