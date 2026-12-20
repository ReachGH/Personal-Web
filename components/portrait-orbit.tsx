"use client";

import type { ReactNode } from "react";
import {
  orbitPoint,
  orbitStyle,
  portraitZ,
  project,
} from "@/lib/portrait-orbit";
import { MonogramSphere } from "@/components/monogram-sphere";
import { useOrbitToy } from "./use-orbit-toy";

import styles from "./portrait-orbit.module.css";
import { cn } from "@/lib/classnames";

// Sample the same ellipse as the moon. Size and opacity follow its depth,
// including the joins between the front and back halves.
const orbitDashes = Array.from({ length: 96 }, (_, index) => {
  const angle = (index / 96) * Math.PI * 2;
  const point = orbitPoint(angle);
  const depth = Math.sin(angle);
  const screen = project(point);
  const x = 500 + screen.x;
  const y = 576 + screen.y;
  const next = project(orbitPoint(angle + 0.001));
  const tangentX = next.x - screen.x;
  const tangentY = next.y - screen.y;
  const halfLength = 7 + 2 * depth;
  const factor = halfLength / Math.hypot(tangentX, tangentY);
  const dx = tangentX * factor;
  const dy = tangentY * factor;
  // Trigonometric results can differ in their last bits between Node and the
  // browser. Serialize to fixed precision so SVG attributes hydrate identically.
  return {
    path: `M ${(x - dx).toFixed(3)} ${(y - dy).toFixed(3)} L ${(x + dx).toFixed(3)} ${(y + dy).toFixed(3)}`,
    width: (2.8 + 0.8 * depth).toFixed(3),
    opacity: (0.28 + 0.12 * depth).toFixed(3),
    front: point.z >= portraitZ,
  };
});

function OrbitTrack({ front = false }: { front?: boolean }) {
  return (
    <svg
      className={cn(
        styles["portrait-orbit-track"],
        front ? styles["portrait-orbit-track-front"] : "",
      )}
      viewBox="0 0 1000 1200"
      aria-hidden="true"
      data-ui={`portrait-orbit-track${front ? " portrait-orbit-track-front" : ""}`}
    >
      {orbitDashes.map((dash, index) =>
        dash.front === front ? (
          <path
            key={index}
            d={dash.path}
            strokeWidth={dash.width}
            opacity={dash.opacity}
          />
        ) : null,
      )}
    </svg>
  );
}

export function PortraitOrbit({ children }: { children: ReactNode }) {
  const { ball, readPose, sceneRef } = useOrbitToy();
  return (
    <div
      className={styles["portrait-orbit-shell"]}
      data-orbit-shell
      data-ui="portrait-orbit-shell"
    >
      <div
        className={styles["portrait-stage"]}
        data-orbit-stage
        data-ui="portrait-stage"
      >
        <OrbitTrack />
        <OrbitTrack front />
        <span
          className={styles["portrait-moon"]}
          data-ui="portrait-moon"
          style={orbitStyle(0)}
        >
          <button
            ref={ball}
            className={styles.ball}
            type="button"
            aria-label="Flick the orbiting monogram"
            title="Drag to throw or tap to flick"
          >
            <MonogramSphere readPose={readPose} sceneRef={sceneRef} />
          </button>
        </span>
        <span
          className={styles["portrait-moon-trail"]}
          style={orbitStyle(-720)}
          data-ui="portrait-moon-trail"
        />
        <span
          className={cn(
            styles["portrait-moon-trail"],
            styles["portrait-moon-trail-faint"],
          )}
          style={orbitStyle(-1200)}
          data-ui="portrait-moon-trail portrait-moon-trail-faint"
        />
        {children}
      </div>
    </div>
  );
}
