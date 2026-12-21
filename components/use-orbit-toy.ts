import { useEffect, useRef } from "react";
import { advanceFlight } from "@/lib/orbit-physics";
import type { MonogramSphereScene } from "@/lib/monogram-sphere";
import { connectHeaderBall } from "./header-ball";
import { orbitAt, orbitStyle, period, type Point } from "@/lib/portrait-orbit";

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

// The browser interpolates the orbit between samples. Its animation clock
// gives the returning ball a moving target.
const orbitFrames = Array.from({ length: 241 }, (_, i) =>
  orbitStyle((period * i) / 240),
);

// Sample the path by distance so the dots stay together at high speeds
// and trace the actual corners of a bounce.
function followThrow(dots: HTMLElement[]) {
  const path: Point[] = [];
  return (p: Point, diameter: number, unit: number) => {
    path.unshift({ x: p.x * unit, y: p.y * unit });
    if (path.length > 32) path.pop();
    let distance = 0;
    let index = 0;
    for (const [i, dot] of dots.entries()) {
      const gap = (diameter * unit) / 2 + 12 + i * 19;
      while (index + 1 < path.length) {
        const a = path[index],
          b = path[index + 1];
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length > 0 && distance + length >= gap) {
          const t = (gap - distance) / length;
          const x = a.x + (b.x - a.x) * t,
            y = a.y + (b.y - a.y) * t;
          dot.style.setProperty(
            "--flight-trail",
            `translate(-50%,-50%) translate(${x}px,${y}px)`,
          );
          break;
        }
        distance += length;
        index++;
      }
      if (index + 1 >= path.length)
        dot.style.setProperty("--flight-trail", "scale(0)");
    }
  };
}

export function useOrbitToy() {
  const ball = useRef<HTMLButtonElement>(null);
  const sceneRef = useRef<MonogramSphereScene | undefined>(undefined);
  const roll = useRef<Point>({ x: 0, y: 0 });

  useEffect(() => {
    const button = ball.current!;
    const anchor = button.parentElement!;
    const stage = button.closest<HTMLElement>("[data-orbit-stage]")!;
    const shell = stage.closest<HTMLElement>("[data-orbit-shell]")!;
    const hero = stage.closest("section")!;
    const header = document.querySelector('[data-ui~="header-surface"]');
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const targets = [
      anchor,
      ...stage.querySelectorAll<HTMLElement>(
        '[data-ui~="portrait-moon-trail"]',
      ),
    ];
    let animations: Animation[] = [];
    let frame = 0;
    let pointer: number | undefined;
    let stretch: ReturnType<typeof stretchTrack> | undefined;
    let grabX = 0,
      grabY = 0,
      lastMove = 0;
    let pressX = 0,
      pressY = 0;
    let pointerX = 0,
      pointerY = 0;
    let vx = 0,
      vy = 0;
    let dragged = false;
    let trail = followThrow(targets.slice(1));
    let position: Point | undefined;
    let diameter = 0;
    const target = () => orbitAt(Number(animations[0]?.currentTime ?? 0));
    const pixels = () => stage.getBoundingClientRect().width / 1000;

    function measure() {
      diameter = anchor.getBoundingClientRect().width / pixels();
    }
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(stage);

    function syncClock() {
      if (motion.matches) {
        for (const animation of animations) animation.cancel();
        animations = [];
        return;
      }
      if (!animations.length) {
        animations = targets.map((element, i) =>
          element.animate(orbitFrames, {
            duration: period,
            iterations: Infinity,
            delay: [0, 720 - period, 1200 - period][i],
          }),
        );
      }
      for (const animation of animations) {
        if (pointer !== undefined || shell.dataset.orbitSuspended === "true")
          animation.pause();
        else animation.play();
      }
    }
    const visibility = new MutationObserver(syncClock);
    visibility.observe(shell, {
      attributes: true,
      attributeFilter: ["data-orbit-suspended"],
    });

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
      vx = vy = 0;
      roll.current = { x: 0, y: 0 };
      position = undefined;
    }

    function arena(returning = false) {
      const bounds = hero.getBoundingClientRect();
      const rect = stage.getBoundingClientRect();
      const unit = rect.width / 1000;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height * 0.48;
      // Keep play in view on short screens. Once the orbit takes over,
      // allow its normal path to cross the fold without trapping the ball.
      const top = returning
        ? bounds.top
        : Math.max(bounds.top, header?.getBoundingClientRect().bottom ?? 0);
      const bottom = returning
        ? bounds.bottom
        : Math.min(bounds.bottom, window.innerHeight);
      const walls = {
        left: (bounds.left - cx) / unit,
        right: (bounds.right - cx) / unit,
        top: (top - cy) / unit,
        bottom: (bottom - cy) / unit,
      };
      return { walls, cx, cy, unit };
    }

    function place(p: Point, home: Point, unit: number) {
      position = p;
      roll.current.x = (p.y - home.y) / diameter;
      roll.current.y = (p.x - home.x) / diameter;
      const dx = (p.x - home.x) * unit;
      const dy = (p.y - home.y) * unit;
      button.style.transform = `translate(${dx}px, ${dy}px)`;
      if (pointer !== undefined) stretch?.(dx, dy);
    }

    function launch(flick: boolean) {
      cancelAnimationFrame(frame);
      const p = position ?? target();
      if (!position || stage.dataset.toy === "held") {
        trail = followThrow(targets.slice(1));
      }
      position = p;
      stage.dataset.toy = "flying";
      const { walls, unit } = arena();
      const speed = Math.min(
        2550,
        Math.max(880, (walls.right - walls.left) * unit * 1.35),
      );
      let home = target();
      const pullX = (p.x - home.x) * unit;
      const pullY = (p.y - home.y) * unit;
      let velocity: Point;
      let strength = 1;
      if (flick) {
        velocity = {
          x: ((p.x < (walls.left + walls.right) / 2 ? 1 : -1) * speed) / unit,
          y: ((p.y < (walls.top + walls.bottom) / 2 ? 1 : -1) * 700) / unit,
        };
      } else {
        if (vx === 0 && vy === 0) {
          // Only a held release uses the stretched track as a slingshot.
          const impulse = Math.min(
            6,
            speed / Math.max(1, Math.hypot(pullX, pullY)),
          );
          vx = -pullX * impulse;
          vy = -pullY * impulse;
        }
        const magnitude = Math.hypot(vx, vy);
        const limit = Math.min(1, (speed * 1.65) / Math.max(1, magnitude));
        strength = Math.min(1, magnitude / speed);
        velocity = { x: (vx * limit) / unit, y: (vy * limit) / unit };
      }
      const flight = {
        position: p,
        velocity,
        elapsed: 0,
        freeTime: 0.4 + strength * (flick ? 1.9 : 2.65),
      };
      let previous = performance.now();
      trail(p, diameter, unit);
      function step(now: number) {
        if (shell.dataset.orbitSuspended === "true") return reset();
        const dt = Math.max(0, Math.min(0.08, (now - previous) / 1000));
        previous = now;
        const next = target();
        const bounds = arena(flight.elapsed >= flight.freeTime + 0.6);
        const settled = advanceFlight(
          flight,
          bounds.walls,
          diameter / 2,
          home,
          next,
          dt,
        );
        home = next;
        place(p, home, bounds.unit);
        trail(p, diameter, bounds.unit);
        if (stretch) {
          const remaining = Math.max(0, 1 - flight.elapsed / 0.24) ** 3;
          stretch(pullX * remaining, pullY * remaining);
          if (!remaining) stretch = undefined;
        }
        if (settled) reset();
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
      syncClock();
      position ??= target();
      stage.dataset.toy = "held";
      const rect = anchor.getBoundingClientRect();
      const cx = rect.left + rect.width / 2,
        cy = rect.top + rect.height / 2;
      const hit = button.getBoundingClientRect();
      grabX = event.clientX - hit.left - hit.width / 2;
      grabY = event.clientY - hit.top - hit.height / 2;
      pointerX = pressX = event.clientX;
      pointerY = pressY = event.clientY;
      stretch?.(0, 0);
      stretch = stretchTrack(stage, cx, cy);
      stretch(event.clientX - grabX - cx, event.clientY - grabY - cy);
      vx = vy = 0;
      dragged = false;
      lastMove = event.timeStamp;
    }

    function placeHeld() {
      const { cx, cy, walls, unit } = arena();
      const old = position ?? target();
      const radius = diameter / 2;
      const x = (pointerX - grabX - cx) / unit;
      const y = (pointerY - grabY - cy) / unit;
      const p = {
        x: Math.max(walls.left + radius, Math.min(walls.right - radius, x)),
        y: Math.max(walls.top + radius, Math.min(walls.bottom - radius, y)),
      };
      place(p, target(), unit);
      return {
        dx: (p.x - old.x) * unit,
        dy: (p.y - old.y) * unit,
      };
    }

    function resizeHold() {
      if (pointer === undefined) return;
      measure();
      stretch?.(0, 0);
      const rect = anchor.getBoundingClientRect();
      stretch = stretchTrack(
        stage,
        rect.left + rect.width / 2,
        rect.top + rect.height / 2,
      );
      placeHeld();
      vx = vy = 0;
    }

    function move(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      // Give touch and mouse presses a small dead zone so a tap can flick
      // even when the finger shifts slightly before release.
      if (!dragged && Math.hypot(pointerX - pressX, pointerY - pressY) < 4)
        return;
      dragged = true;
      const { dx, dy } = placeHeld();
      // A flick after a stationary hold starts a fresh velocity sample.
      const elapsed = event.timeStamp - lastMove;
      if (elapsed > 90) vx = vy = 0;
      const dt = Math.max(4, Math.min(50, elapsed)) / 1000;
      const weight = 1 - Math.exp(-dt / 0.03);
      vx += weight * (dx / dt - vx);
      vy += weight * (dy / dt - vy);
      lastMove = event.timeStamp;
    }

    function up(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      if (event.clientX !== pointerX || event.clientY !== pointerY) move(event);
      pointer = undefined;
      syncClock();
      if (event.timeStamp - lastMove > 90) vx = vy = 0;
      launch(!dragged);
    }
    function cancelDrag(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      cancelHold();
    }
    function cancelHold() {
      if (pointer === undefined) return;
      reset();
      syncClock();
    }
    function click(event: MouseEvent) {
      if (event.detail === 0 && pointer === undefined) launch(true);
    }
    function syncMotion() {
      if (stage.dataset.toy === "header" && !motion.matches) return;
      button.disabled = motion.matches;
      if (button.disabled || document.hidden) reset();
      syncClock();
    }
    syncMotion();
    const events = new AbortController();
    const { signal } = events;
    const disconnect = connectHeaderBall({
      button,
      stage,
      motion,
      signal,
      capture(canvas) {
        const textured = sceneRef.current?.snapshot(canvas) ?? false;
        reset();
        syncClock();
        return textured;
      },
    });
    button.addEventListener("pointerdown", down, { signal });
    button.addEventListener("pointermove", move, { signal });
    button.addEventListener("pointerup", up, { signal });
    button.addEventListener("pointercancel", cancelDrag, { signal });
    button.addEventListener("lostpointercapture", cancelDrag, { signal });
    button.addEventListener("click", click, { signal });
    window.addEventListener("resize", resizeHold, { signal });
    window.addEventListener("blur", cancelHold, { signal });
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") cancelHold();
      },
      { signal },
    );
    motion.addEventListener("change", syncMotion, { signal });
    document.addEventListener("visibilitychange", syncMotion, { signal });
    return () => {
      events.abort();
      disconnect();
      visibility.disconnect();
      resize.disconnect();
      for (const animation of animations) animation.cancel();
      reset();
    };
  }, []);

  return { ball, roll, sceneRef };
}
