// World space is centred on the orbit, with 1000 units across the portrait.
// Y points down to match the page. Positive Z points towards the camera.
export type Point3 = { x: number; y: number; z: number };
export type SpherePose = {
  position: Point3;
  diameter: number;
  roll: { x: number; y: number };
};

export const cameraZ = 6000;
export const period = 24000;
const tilt = 0.33;
const angle = (-28 * Math.PI) / 180;
const cos = Math.cos(angle);
const sin = Math.sin(angle);
export const portraitZ = cameraZ * tilt * tilt;
export const diameterFactor = 0.88;

export function project(p: Point3) {
  const scale = cameraZ / (cameraZ - p.z);
  return { x: p.x * scale, y: p.y * scale, scale };
}

// A tilted ellipse. Offset its centre to keep the *projected* path centred
// on the portrait, even though the near arc is closer to the camera.
export function orbitPoint(theta: number): Point3 {
  const depth = Math.sin(theta);
  const x = 560 * Math.sqrt(1 - tilt * tilt) * Math.cos(theta);
  const y = 480 * (depth - tilt);
  return {
    x: x * cos - y * sin,
    y: x * sin + y * cos,
    z: cameraZ * tilt * depth,
  };
}

export function orbitAt(ms: number) {
  const phase = 0.876 + (ms / period) * 2 * Math.PI;
  return orbitPoint(phase + 0.135 * Math.cos(phase));
}

// The hit target, halo and fallback follow the same perspective projection
// as the mesh. Container units keep the animation responsive on resize.
export function orbitStyle(ms: number) {
  const point = orbitAt(ms);
  const { x, y, scale } = project(point);
  return {
    transform: `translate(-50%, -50%) translate(${(x / 10).toFixed(5)}cqw, ${(y / 10).toFixed(5)}cqw) scale(${(scale * diameterFactor).toFixed(6)})`,
    zIndex: point.z >= portraitZ ? 3 : 1,
  };
}
