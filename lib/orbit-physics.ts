import type { Point } from "./portrait-orbit";

export type Walls = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};
export type Flight = {
  position: Point;
  velocity: Point;
  elapsed: number;
  freeTime: number;
  orbitalVelocity?: Point;
};

function bounce(
  p: Point,
  v: Point,
  axis: "x" | "y",
  edge: number,
  sign: number,
  radius: number,
) {
  const limit = edge - sign * radius;
  if (sign * (p[axis] - limit) <= 0) return;
  p[axis] = limit;
  if (sign * v[axis] > 0) v[axis] *= -0.91;
}

export function advanceFlight(
  flight: Flight,
  walls: Walls,
  radius: number,
  home: Point,
  next: Point,
  seconds: number,
) {
  if (seconds <= 0) return false;
  const { position: p, velocity: v } = flight;
  const steps = Math.ceil(seconds * 120);
  const dt = seconds / steps;
  const ux = (next.x - home.x) / seconds;
  const uy = (next.y - home.y) / seconds;
  // Carry the acceleration of the target through the final approach.
  if (flight.orbitalVelocity && flight.elapsed >= flight.freeTime + 0.6) {
    v.x += ux - flight.orbitalVelocity.x;
    v.y += uy - flight.orbitalVelocity.y;
  }
  flight.orbitalVelocity = { x: ux, y: uy };

  for (let i = 0; i < steps; i++) {
    flight.elapsed += dt;
    const t = Math.max(
      0,
      Math.min(1, (flight.elapsed - flight.freeTime) / 0.6),
    );
    const capture = t * t * (3 - 2 * t);
    // Match the moving orbit's velocity as well as position. A tangential
    // component bends the return towards the orbit instead of cutting across it.
    const dx = p.x - (home.x + ux * i * dt);
    const dy = p.y - (home.y + uy * i * dt);
    const drag = 0.11 * (1 - capture);
    v.x -= (drag * v.x + capture * (11 * (v.x - ux) + 36 * dx - 11 * dy)) * dt;
    v.y -= (drag * v.y + capture * (11 * (v.y - uy) + 36 * dy + 11 * dx)) * dt;
    p.x += v.x * dt;
    p.y += v.y * dt;
    bounce(p, v, "x", walls.left, -1, radius);
    bounce(p, v, "x", walls.right, 1, radius);
    bounce(p, v, "y", walls.top, -1, radius);
    bounce(p, v, "y", walls.bottom, 1, radius);
  }
  const separation = Math.hypot(p.x - next.x, p.y - next.y);
  const relativeSpeed = Math.hypot(v.x - ux, v.y - uy);
  return (
    flight.elapsed > flight.freeTime && separation < 2 && relativeSpeed < 18
  );
}
