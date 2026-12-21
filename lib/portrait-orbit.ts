// Coordinates use 1000 units across the portrait, with Y pointing down.
export type Point = { x: number; y: number };

export const period = 24000;
const tilt = (-28 * Math.PI) / 180;
const cos = Math.cos(tilt);
const sin = Math.sin(tilt);

export function orbitPoint(angle: number): Point {
  const x = 530 * Math.cos(angle);
  const y = 480 * Math.sin(angle);
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}

// Keep the lower arc in front of the portrait as part of its artwork.
export function isFrontArc(angle: number) {
  return Math.sin(angle) >= 0.33;
}

const orbitAngle = (ms: number) => 0.96 + (ms / period) * 2 * Math.PI;

export function orbitAt(ms: number) {
  return orbitPoint(orbitAngle(ms));
}

export function orbitStyle(ms: number) {
  const angle = orbitAngle(ms);
  const { x, y } = orbitPoint(angle);
  return {
    transform: `translate(-50%, -50%) translate(${(x / 10).toFixed(5)}cqw, ${(y / 10).toFixed(5)}cqw)`,
    zIndex: isFrontArc(angle) ? 3 : 1,
  };
}
