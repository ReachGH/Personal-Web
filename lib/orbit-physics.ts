import { cameraZ, project, type Point3 } from "./portrait-orbit";

export type Walls = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};
export type Flight = {
  position: Point3;
  velocity: Point3;
  elapsed: number;
  freeTime: number;
  orbitalVelocity?: Point3;
};

function wallInset(edge: number, radius: number) {
  return Math.hypot(1, edge / cameraZ) * radius;
}

// For an edge at screen coordinate s, the wall is the plane
// x + s*z/cameraZ = s (or y for top/bottom). Reflect the normal component
// only, including Z, so a ball moving towards the viewer can't ride a wall.
function bounce(
  p: Point3,
  v: Point3,
  axis: "x" | "y",
  edge: number,
  sign: number,
  radius: number,
) {
  const slope = edge / cameraZ;
  const penetration =
    sign * (p[axis] + slope * p.z - edge) + wallInset(edge, radius);
  if (penetration <= 0) return;
  const normalSpeed = sign * (v[axis] + slope * v.z);
  const divisor = 1 + slope * slope;
  const impulse = (1.91 * Math.max(0, normalSpeed)) / divisor;
  const correction = penetration / divisor;
  p[axis] -= sign * correction;
  p.z -= sign * correction * slope;
  v[axis] -= sign * impulse;
  v.z -= sign * impulse * slope;
}

export function advanceFlight(
  flight: Flight,
  walls: Walls,
  radius: number,
  home: Point3,
  next: Point3,
  seconds: number,
) {
  if (seconds <= 0) return false;
  const { position: p, velocity: v } = flight;
  const steps = Math.ceil(seconds * 120);
  const dt = seconds / steps;
  const ux = (next.x - home.x) / seconds;
  const uy = (next.y - home.y) / seconds;
  const uz = (next.z - home.z) / seconds;
  // Carry the acceleration of the target through the final approach.
  if (flight.orbitalVelocity && flight.elapsed >= flight.freeTime + 0.6) {
    v.x += ux - flight.orbitalVelocity.x;
    v.y += uy - flight.orbitalVelocity.y;
    v.z += uz - flight.orbitalVelocity.z;
  }
  flight.orbitalVelocity = { x: ux, y: uy, z: uz };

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
    const dz = p.z - (home.z + uz * i * dt);
    const drag = 0.11 * (1 - capture);
    v.x -= (drag * v.x + capture * (11 * (v.x - ux) + 36 * dx - 11 * dy)) * dt;
    v.y -= (drag * v.y + capture * (11 * (v.y - uy) + 36 * dy + 11 * dx)) * dt;
    v.z -= (drag * v.z + capture * (11 * (v.z - uz) + 36 * dz)) * dt;
    p.x += v.x * dt;
    p.y += v.y * dt;
    p.z += v.z * dt;
    bounce(p, v, "x", walls.left, -1, radius);
    bounce(p, v, "x", walls.right, 1, radius);
    bounce(p, v, "y", walls.top, -1, radius);
    bounce(p, v, "y", walls.bottom, 1, radius);
    const limit = cameraZ * 0.51;
    if (Math.abs(p.z) > limit) {
      if (p.z * v.z > 0) v.z *= -0.9;
      p.z = Math.sign(p.z) * limit;
    }
    // A corner or depth collision can push the centre into a second wall.
    // Fit the sphere at its resolved depth without applying another impulse.
    const projection = 1 - p.z / cameraZ;
    p.x = Math.max(
      walls.left * projection + wallInset(walls.left, radius),
      Math.min(p.x, walls.right * projection - wallInset(walls.right, radius)),
    );
    p.y = Math.max(
      walls.top * projection + wallInset(walls.top, radius),
      Math.min(
        p.y,
        walls.bottom * projection - wallInset(walls.bottom, radius),
      ),
    );
  }
  const separation = Math.hypot(p.x - next.x, p.y - next.y, p.z - next.z);
  const relativeSpeed = Math.hypot(v.x - ux, v.y - uy, v.z - uz);
  return (
    flight.elapsed > flight.freeTime && separation < 2 && relativeSpeed < 18
  );
}

// Convert a pointer throw to world velocity by differentiating the perspective
// projection. The initial screen direction stays true even far from the lens axis.
export function launchVelocity(
  position: Point3,
  screenX: number,
  screenY: number,
  vz: number,
) {
  const scale = project(position).scale;
  return {
    x: screenX / scale - (position.x * vz) / (cameraZ - position.z),
    y: screenY / scale - (position.y * vz) / (cameraZ - position.z),
    z: vz,
  };
}
