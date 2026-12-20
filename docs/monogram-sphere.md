# Three.js monogram sphere

The orbiting `r.` is a matte Three.js sphere with very light diffuse shading, without reflections or cast shadows. Strong ambient fill (0.94π) and a weak directional light (0.10π) compensate for Lambert's 1/π response, keeping brightness around 94–104% of the base colour in linear space. In its orbit it spins upright around its vertical axis once every ten seconds, with matching monograms on opposite hemispheres and no tumbling or rocking. A smooth speed curve lingers on the readable marks and passes more quickly through edge-on views; rotation stays continuous in one direction. During a throw the sphere rolls with its movement. It bounces freely, then gradually matches the position and speed of the orbit. Reduced motion disables both animations.

The sphere travels along a tilted 3D ellipse once every 24 seconds. A Three.js perspective camera projects the moving mesh. Its radius is fixed for a given portrait width. The browser interpolates projected keyframes for the hit target and halo, with the trailing dots following 0.72 and 1.2 seconds later. The same animation clock drives the mesh. A depth comparison switches the sphere between layers on either side of the portrait.

The pointer controls the sphere on a plane at its current depth. Upward throws recede and downward throws approach. A held pull stores tension in the dashed track. A flick sends the ball through the portrait plane. The simulation integrates in steps of at most 1/120 second, reflects velocity against the angled boundaries of the camera view and gradually matches the moving orbit’s position and velocity.

The SVG track samples the same ellipse with 96 short, rounded dashes; their length, stroke weight and opacity vary continuously with depth. SVG values are serialized to three decimal places to avoid hydration mismatches from tiny server/browser trigonometric differences. The two track halves share the same formula at their joins and sit behind/in front of the portrait, as does the orbiting sphere. The path, trail and depth animation need no JavaScript frame loop.

## Scrolling

On the homepage, scrolling down carries the ball from its current position into the sticky header, even during a drag or a throw. The header uses a front-facing frame so the monogram remains visible as the sphere turns. This keeps WebGL idle when the portrait leaves the viewport. Without WebGL the header uses the same letter and dot as the hero fallback.

Scroll speed adds momentum. The ball slows to a gentle bounce between scrolls. Contact with an edge adds spin in the direction of friction, and the pull into or out of the header also turns the ball. It passes behind the labels without fading or intercepting clicks. Scrolling back to the portrait guides it to the current orbit position. Reduced motion disables the transfer.

## Rendering budget

- One mesh, one material, one draw call per update, and 1,472 triangles (`SphereGeometry(1, 32, 24)`).
- A small transparent WebGL canvas follows the badge. A small camera crop follows the mesh, keeping the drawing buffer at or below 160 × 160 pixels. The portrait, track and trail remain DOM/CSS.
- The spin uses a time-based animation-frame loop capped at 30 fps. WebGL stops when offscreen or in a hidden tab, and for reduced motion. The projected keyframes pause alongside it.
- One Lambert material, one ambient light and one weak directional light; no specular highlights, shadow maps, post-processing, environment maps, controls, model loaders or React Three Fiber.
- One locally generated 512 × 256 texture; no model or texture network requests. Theme changes redraw the existing texture, and a ResizeObserver updates the buffer only when its size changes. Active frames update the mesh pose and camera crop in the existing scene.
- Geometry, material, texture, renderer, WebGL context and observers are released on unmount. Context loss switches to the CSS fallback.

## Loading and fallback

`components/monogram-sphere.tsx` loads `lib/monogram-sphere.ts` through a dynamic import, scheduled during browser idle time after the portrait enters the viewport. The original CSS monogram remains visible until the first 3D frame is ready. Initial reduced-motion preferences skip the Three.js import entirely. Unsupported WebGL and failed imports retain the CSS fallback, and changes to reduced-motion preferences are handled live.

Three.js adds JavaScript compared with the earlier CSS-only badge. In the measured production build, the deferred sphere chunk was about **130 KiB gzip**. This is a local gzip estimate, not a guaranteed hosting transfer size. That chunk was absent from the reduced-motion page's network requests.

## Local measurements before the perspective update

Measured with installed Chrome on Windows on 31 October 2026, using a production build, a 1440 × 900 viewport and device scale factor 2:

| Measurement                              | Result                                            |
| ---------------------------------------- | ------------------------------------------------- |
| Active spin rendering budget             | Capped at 30 frames per second                    |
| Draw calls / triangles per update        | 1 / 1,472                                         |
| Drawing buffer in this configuration     | 124 × 124 pixels                                  |
| Draws during a 200 ms offscreen interval | 0                                                 |
| Cleanup after client navigation          | 4 buffers, 1 texture and 1 shader program deleted |
| Initial reduced-motion page              | No WebGL canvas or deferred sphere chunks         |

These measurements check the rendering budget and lifecycle behavior; they are not a battery benchmark or a guarantee of frame rate on every device. The browser tests additionally check hidden-tab event handling, live reduced-motion changes, unavailable WebGL, context loss and remounting after navigation. The hidden-tab test dispatches a visibility-change event with an overridden visibility value, so it exercises the handler without depending on headless tab focus.

The implementation follows the Three.js guides on [bounded drawing-buffer resolution](https://threejs.org/manual/pages/responsive.html), [rendering only when needed](https://threejs.org/manual/pages/rendering-on-demand.html), and [disposing GPU resources](https://threejs.org/manual/pages/how-to-dispose-of-objects.html).
