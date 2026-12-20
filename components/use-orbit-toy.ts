import { useCallback, useEffect, useRef } from "react";
import { advanceFlight, launchVelocity } from "@/lib/orbit-physics";
import type { MonogramSphereScene } from "@/lib/monogram-sphere";
import { connectHeaderBall } from "./header-ball";
import {
  cameraZ,
  diameterFactor,
  orbitAt,
  orbitStyle,
  period,
  portraitZ,
  project,
  type Point3,
  type SpherePose,
} from "@/lib/portrait-orbit";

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

// The browser interpolates the projected hit targets between samples.
// The same animation clock drives the 3D mesh and the return trajectory.
const orbitFrames = Array.from({ length: 241 }, (_, i) =>
  orbitStyle((period * i) / 240),
);

// Sample the path by distance so the dots stay together at high speeds
// and trace the actual corners of a bounce.
function followThrow(dots: HTMLElement[]) {
  const path: Point3[] = [];
  return (p: Point3, diameter: number, unit: number) => {
    const screen = project(p);
    path.unshift({ x: screen.x * unit, y: screen.y * unit, z: p.z });
    if (path.length > 32) path.pop();
    let distance = 0;
    let index = 0;
    for (const [i, dot] of dots.entries()) {
      const gap = (diameter * unit * screen.scale) / 2 + 12 + i * 19;
      while (index + 1 < path.length) {
        const a = path[index],
          b = path[index + 1];
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        if (length > 0 && distance + length >= gap) {
          const t = (gap - distance) / length;
          const x = a.x + (b.x - a.x) * t,
            y = a.y + (b.y - a.y) * t;
          const z = a.z + (b.z - a.z) * t;
          dot.style.setProperty(
            "--flight-trail",
            `translate(-50%,-50%) translate(${x}px,${y}px) scale(${screen.scale})`,
          );
          dot.style.setProperty("--trail-depth", z > portraitZ ? "3" : "1");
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
  const clock = useRef<Animation | null>(null);
  const pose = useRef<SpherePose>({
    position: orbitAt(0),
    diameter: 156,
    roll: { x: 0, y: 0 },
  });
  const playing = useRef(false);
  const readPose = useCallback(() => {
    if (!playing.current) {
      pose.current.position = orbitAt(Number(clock.current?.currentTime ?? 0));
    }
    return pose.current;
  }, []);

  useEffect(() => {
    const button = ball.current!;
    const anchor = button.parentElement!;
    const stage = button.closest<HTMLElement>("[data-orbit-stage]")!;
    const shell = stage.closest<HTMLElement>("[data-orbit-shell]")!;
    const hero = stage.closest("section")!;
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
    let vx = 0,
      vy = 0;
    let dragged = false;
    let trail = followThrow(targets.slice(1));
    const current = pose.current;
    const target = () => orbitAt(Number(clock.current?.currentTime ?? 0));
    const pixels = () => stage.getBoundingClientRect().width / 1000;

    function measure() {
      current.diameter = (anchor.offsetWidth * diameterFactor) / pixels();
    }
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(stage);

    function syncClock() {
      if (motion.matches) {
        for (const animation of animations) animation.cancel();
        animations = [];
        clock.current = null;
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
        clock.current = animations[0];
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
      delete anchor.dataset.depth;
      button.style.removeProperty("transform");
      vx = vy = 0;
      current.roll = { x: 0, y: 0 };
      playing.current = false;
    }

    function arena() {
      const bounds = hero.getBoundingClientRect();
      const rect = stage.getBoundingClientRect();
      const unit = rect.width / 1000;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height * 0.48;
      const walls = {
        left: (bounds.left - cx) / unit,
        right: (bounds.right - cx) / unit,
        top: (bounds.top - cy) / unit,
        bottom: (bounds.bottom - cy) / unit,
      };
      return { walls, cx, cy, unit };
    }

    function place(p: Point3, home: Point3, unit: number) {
      current.position = p;
      current.roll.x = (home.y - p.y) / current.diameter;
      current.roll.y = (p.x - home.x) / current.diameter;
      const base = project(home);
      const screen = project(p);
      const dx = (screen.x - base.x) * unit;
      const dy = (screen.y - base.y) * unit;
      const scale = base.scale * diameterFactor;
      button.style.transform = `translate(${dx / scale}px, ${dy / scale}px) scale(${screen.scale / base.scale})`;
      anchor.dataset.depth = p.z >= portraitZ ? "front" : "back";
      if (pointer !== undefined) stretch?.(dx, dy);
    }

    function launch(flick: boolean) {
      cancelAnimationFrame(frame);
      const p = readPose().position;
      if (!playing.current || stage.dataset.toy === "held") {
        trail = followThrow(targets.slice(1));
      }
      playing.current = true;
      stage.dataset.toy = "flying";
      const { walls, unit } = arena();
      const speed = Math.min(
        2550,
        Math.max(880, (walls.right - walls.left) * unit * 1.35),
      );
      let home = target();
      const start = project(p);
      const base = project(home);
      const pullX = (start.x - base.x) * unit;
      const pullY = (start.y - base.y) * unit;
      const near = p.z > portraitZ;
      let velocity: Point3;
      let strength = 1;
      if (flick) {
        // A tap on the far pass needs more forward momentum and less
        // sideways speed to clear the portrait before reaching a wall.
        velocity = {
          x:
            ((start.x < (walls.left + walls.right) / 2 ? 1 : -1) *
              speed *
              (near ? 1.32 : 0.6)) /
            unit,
          y:
            ((start.y < (walls.top + walls.bottom) / 2 ? 1 : -1) *
              (near ? 1100 : 500)) /
            unit,
          z: (near ? -1 : 1) * cameraZ * 1.2,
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
        const direction = Math.abs(vy) < 100 ? (near ? -1 : 1) : Math.sign(vy);
        const depthSpeed = direction * cameraZ * strength * 1.05;
        velocity = launchVelocity(
          p,
          (vx * limit) / unit,
          (vy * limit) / unit,
          depthSpeed,
        );
      }
      const flight = {
        position: p,
        velocity,
        elapsed: 0,
        freeTime: 0.4 + strength * (flick ? 1.9 : 2.65),
      };
      let previous = performance.now();
      trail(p, current.diameter, unit);
      function step(now: number) {
        if (shell.dataset.orbitSuspended === "true") return reset();
        const dt = Math.max(0, Math.min(0.08, (now - previous) / 1000));
        previous = now;
        const next = target();
        const bounds = arena();
        const settled = advanceFlight(
          flight,
          bounds.walls,
          current.diameter / 2,
          home,
          next,
          dt,
        );
        home = next;
        place(p, home, bounds.unit);
        trail(p, current.diameter, bounds.unit);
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
      readPose();
      playing.current = true;
      stage.dataset.toy = "held";
      const rect = anchor.getBoundingClientRect();
      const cx = rect.left + rect.width / 2,
        cy = rect.top + rect.height / 2;
      const hit = button.getBoundingClientRect();
      grabX = event.clientX - hit.left - hit.width / 2;
      grabY = event.clientY - hit.top - hit.height / 2;
      pressX = event.clientX;
      pressY = event.clientY;
      stretch?.(0, 0);
      stretch = stretchTrack(stage, cx, cy);
      stretch(event.clientX - grabX - cx, event.clientY - grabY - cy);
      vx = vy = 0;
      dragged = false;
      lastMove = event.timeStamp;
    }

    function move(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      // Give touch and mouse presses a small dead zone so a tap can flick
      // even when the finger shifts slightly before release.
      if (
        !dragged &&
        Math.hypot(event.clientX - pressX, event.clientY - pressY) < 4
      )
        return;
      dragged = true;
      const { cx, cy, walls, unit } = arena();
      const old = current.position;
      const scale = project(old).scale;
      const radius = (current.diameter * scale) / 2;
      const x = (event.clientX - grabX - cx) / unit;
      const y = (event.clientY - grabY - cy) / unit;
      const p = {
        x:
          Math.max(walls.left + radius, Math.min(walls.right - radius, x)) /
          scale,
        y:
          Math.max(walls.top + radius, Math.min(walls.bottom - radius, y)) /
          scale,
        z: old.z,
      };
      place(p, target(), unit);
      const dt = Math.max(4, event.timeStamp - lastMove) / 1000;
      const weight = 1 - Math.exp(-dt / 0.03);
      vx += weight * (((p.x - old.x) * scale * unit) / dt - vx);
      vy += weight * (((p.y - old.y) * scale * unit) / dt - vy);
      lastMove = event.timeStamp;
    }

    function up(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      pointer = undefined;
      syncClock();
      if (event.timeStamp - lastMove > 90) vx = vy = 0;
      launch(!dragged);
    }
    function cancelDrag(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      reset();
      syncClock();
    }
    function click(event: MouseEvent) {
      if (event.detail === 0 && pointer === undefined) launch(true);
    }
    function syncMotion() {
      if (stage.dataset.toy === "header") return;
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
    motion.addEventListener("change", syncMotion, { signal });
    document.addEventListener("visibilitychange", syncMotion, { signal });
    return () => {
      events.abort();
      disconnect();
      visibility.disconnect();
      resize.disconnect();
      for (const animation of animations) animation.cancel();
      clock.current = null;
      reset();
    };
  }, [readPose]);

  return { ball, readPose, sceneRef };
}
