# Hero cube & Geometry Lab — technical documentation

This covers the interactive hero cube on `index.html` and the full-screen **Geometry Lab** canvas that opens when the cube is tapped.

| Concern | File |
| --- | --- |
| Shared 3D math (quaternions, matrices, slerp, frame conversion) | `assets/js/math3d.js` |
| Hero cube: orientation, drag/swipe, inertia, tap, keyboard | `assets/js/hero-cube.js` |
| Geometry Lab: procedural geometry, morphing, renderer, input | `assets/js/geometry-lab.js` |
| Markup: hero scene, inner core, hint, `<dialog>` | `index.html` |
| Styles: fluid sizing, core, drag states, dialog | `assets/css/styles.css` |
| Hero entrance, parallax, float (GSAP) | `assets/js/main.js` → `initHero()` |

Script order matters (all `defer`): `gsap` → `ScrollTrigger` → `data.js` → `math3d.js` → `hero-cube.js` → `geometry-lab.js` → `main.js`. `main.js` calls `HeroCube.init()` from `initHero()`.

---

## 1. Orientation: why quaternions?

The original cube used `rotateX(-22deg) rotateY(θ)` and tweened θ. Euler angles work for an automatic spin, but they break down for free dragging: once the cube has been turned 90° the "vertical drag" axis becomes a roll (gimbal behaviour).

Now the orientation is one **unit quaternion** `q = [w, x, y, z]`. Every frame it is converted to a 3×3 rotation matrix and written to the cube as `matrix3d()`.

**Quaternion → matrix** (row-major, column vectors):

```
| 1−2(y²+z²)   2(xy−wz)    2(xz+wy) |
| 2(xy+wz)     1−2(x²+z²)  2(yz−wx) |
| 2(xz−wy)     2(yz+wx)    1−2(x²+y²) |
```

CSS `matrix3d()` takes its 16 values in **column-major** order, so `qToCss()` transposes the matrix as it writes it out.

**Initial pose.** CSS multiplies transform lists left to right, so `rotateX(−22°) rotateY(35°) = Rx·Ry`. That equals the quaternion product `q = qX(−22°) ⊗ qY(35°)`. The numeric check gives a maximum error of 5.6e‑17 against the explicit matrix product.

## 2. Trackball drag (screen-space rotation)

The CSS frame has x pointing right, **y pointing down**, and z towards the viewer. A pointer delta `(dx, dy)` rotates the cube about the in-plane axis perpendicular to the motion:

```
axis  = (−dy, dx, 0)          (CSS, y-down)
angle = |(dx, dy)| · k        k = π / sceneWidth   (a full-width drag ≈ half a turn)
q ← q(axis·angle) ⊗ q          pre-multiply = rotate in screen space
```

Check: dragging right rotates about +y, so the front point (0,0,1) moves to (+0.30, 0, 0.96). Dragging down rotates about −x, so the front moves to +y, which is down on screen. In the Geometry Lab the frame is y-up, so the axis there is `(dy, dx, 0)`.

`qFromVec(v)` builds a quaternion from a rotation vector (the axis scaled by the angle):
`q = [cos(|v|/2), (v/|v|)·sin(|v|/2)]`.

## 3. Inertia and auto-spin

- While dragging, angular velocity is estimated with a low-pass filter: `ω ← 0.65·ω + 0.35·(v/Δt)`.
- After release it is integrated every frame: `q ← q(ω·Δt) ⊗ q`, then renormalised to stop drift.
- Decay is exponential and frame-rate independent: `ω(t) = ω₀·e^(−k·t)` with k = 3.2 s⁻¹ (half-life ≈ ln2/3.2 ≈ 0.22 s). Velocity is clamped to 14 rad/s. If the pointer was held still for more than 80 ms before release, the throw is cancelled.
- **Auto-spin** is 2π/20 rad/s (one turn every 20 s, as before) about the *tilted* vertical axis `a = Rx(−22°)·(0,1,0) = (0, 0.927, −0.375)`. Because `qa(dθ) ⊗ qX(−22) ⊗ qY(35) = qX(−22) ⊗ qY(35+dθ)`, the untouched cube looks exactly like the original design.
- **Tap vs drag:** less than 8 px of movement and under 500 ms counts as a tap and opens the lab.
- The loop pauses while the hero is off-screen (IntersectionObserver), while the lab is open, and when nothing is moving (no DOM writes at rest).

## 4. Responsive sizing

The cube edge is fluid in both width and height, so it fits narrow phones and short landscape screens:

```css
--cube: clamp(118px, min(36vw, 30svh), 210px);           /* < 1024px: stacked layout */
--cube: clamp(180px, min(19vw, 34svh), 290px);           /* ≥ 1024px: two-column hero */
```

A `vh` declaration comes first as a fallback for browsers without `svh`. The scene is `1.9 × --cube`, which leaves room for the √3 ≈ 1.73× corner-to-corner diagonal while the cube rotates. Example sizes: 375 px phone → 135 px cube; 1366×768 laptop → 260 px; 1600 px or wider → 290 px (cap).

Touch: the scene uses `touch-action: pan-y`, so **horizontal swipes rotate the cube and vertical swipes still scroll the page**. When the browser takes over a vertical scroll it fires `pointercancel`, which is treated as a release with no tap. The lab canvas uses `touch-action: none` for full control, including pinch.

## 5. Custom geometry

### 5.1 Hero inner core
A nested cube at 0.42× scale inside the main cube, spinning on its own axis (`rotateX(360°) rotateY(−720°)` over 14 s). A cube inside a cube is what a tesseract looks like when projected into 3D. The faces were made slightly more translucent (0.85 → 0.62 alpha) so the core shows through.

### 5.2 Subdivided cube (Geometry Lab base mesh)
Lattice points `(i, j, k) ∈ {0..N}³` mapped to `p = 2·(i,j,k)/N − 1`. A point is kept if any coordinate is 0 or N (that is, it lies on the surface).

| Quantity | Formula | N = 8 (phones) | N = 12 (desktop) |
| --- | --- | --- | --- |
| Vertices | (N+1)³ − (N−1)³ = 6N² + 2 | 386 | 866 |
| Edges | 12N² | 768 | 1 728 |
| Faces (quads) | 6N² | 384 | 864 |
| Euler χ | V − E + F | 2 | 2 |

An edge between axis neighbours lies on the surface only if one of the other two coordinates is on the boundary. That rule produces exactly 12N² edges, and the count was verified in code for N = 1, 2, 8, 12.

### 5.3 Shape functions (all map the same vertices, so they can morph)
- **Cube:** `f(p) = p`
- **Sphere:** Philip Nowell's cube→sphere map, which spaces vertices more evenly than `normalize(p)`:
  `x′ = x·√(1 − y²/2 − z²/2 + y²z²/3)`, with y′ and z′ following the same cyclic pattern. Every surface point lands at radius exactly 1 (verified: min = max = 1.000000), then scaled ×1.3.
- **Twist:** `φ = y·(π/2)·sin(0.9t)`, `(x, z) ← [[cos φ, −sin φ], [sin φ, cos φ]]·(x, z)`. The rotation angle grows with height, and the twist breathes over time.
- **Wave:** start from the sphere and take `θ = atan2(z, x)` (azimuth) and `φ = acos(y)` (polar angle). Then `r = 1.3·(1 + 0.16·sin(3θ + 1.5t)·sin(4φ))`. The `sin(4φ)` term is zero at the poles, which keeps the surface smooth there.

### 5.4 Morphing
GSAP tweens a weight object `{cube, sphere, twist, wave}`, and each vertex is `v = Σ wᵢ·fᵢ(p)`. The weights always sum to 1 (a convex blend), so every vertex moves in a straight line from one shape to the next. Only shapes with a weight above 0.001 are evaluated.

### 5.5 Tesseract (4D)
- Vertices: `{±1}⁴` → 16. Edges: index pairs whose 4-bit codes differ in one bit (`x & (x−1) === 0`) → 32. 24 square faces, 8 cubic cells, χ = V − E + F − C = 0.
- Rotation in the **XW** plane by `a = 0.6t` and the **ZW** plane by `b = 0.37t`. These rotations exist only in 4D, which is why the inner cube appears to turn "inside out".
- 4D→3D perspective with the 4D camera at w = d = 3: `k = 0.62·d / (d − w)`, `(x,y,z) ← (x,y,z)·k`. After that it goes through the normal 3D pipeline.
- It has a different topology from the mesh, so it **cross-fades** (`mix.mesh` ↔ `mix.tess`) instead of morphing.

## 6. Renderer (Canvas 2D, no WebGL)

1. **Rotate:** `v′ = R·v`, where R comes from the quaternion.
2. **Project:** focal length `f = (min(W,H)/2) / tan(FOV/2)` with FOV = 50°. Scale `s = f / (D − z′)` (camera distance D, z toward the viewer). Screen position: `(cx + x′s, cy − y′s)`; the y is negated because canvas y points down.
3. **Depth cueing:** each edge's mean depth is normalised to [0, 1] over ±2.1 and sorted into 7 buckets. Colour goes violet → cyan → green from back to front, with `alpha = 0.14 + 0.86·d²`. Each bucket is drawn as **one path and one stroke**, which keeps canvas state changes to 14 per frame.
4. **Glow:** two passes (3.6 px at 16 % alpha, then 1.1 px at full alpha) with `globalCompositeOperation = "lighter"` (additive). Additive blending doesn't depend on draw order, so no painter's sort is needed.
5. **Gizmo:** the columns of R are the object's local x/y/z axes in world space. They are drawn top-right, back to front.
6. **HiDPI:** the backing store is `CSS size × min(devicePixelRatio, 2)` and `ctx.setTransform(dpr, …)` is applied, kept up to date by a ResizeObserver.

**Zoom:** wheel uses `D ← D·e^(0.0015·Δy)`. Pinch uses `D = D₀·(d₀ / d)`, where d is the distance between the two fingers. D is clamped to [3, 11].

**Reset view:** `slerp(q, q_home, t)` along the shortest arc (q and −q are the same rotation, so the sign is flipped when the dot product is below 0), with D lerped back to 5, run as a 0.9 s GSAP tween.

## 7. Hand-off between the hero and the lab

The lab opens **in the cube's current orientation**, and when it closes the cube **keeps the lab's final orientation**. The two frames differ by a y-mirror `S = diag(1, −1, 1)`, so `R_lab = S·R_css·S`. For quaternions this is `(w, x, y, z) → (w, −x, y, −z)` (`qFlipY`, which is its own inverse; verified to 5.6e‑17).

**Open/close animation (GSAP):** the dialog's `clip-path` animates from `circle(0 at tap point)` to `circle(r)`, where `r = hypot(max(x, W−x), max(y, H−y))`, the distance to the farthest viewport corner. UI pieces (`.lab-anim`) stagger in, and the mesh scales from 0.55 to 1. Closing reverses the circle back to the tap point.

## 8. Controls

| | Hero cube | Geometry Lab |
| --- | --- | --- |
| Mouse | drag to rotate, click to open | drag rotate, wheel zoom |
| Touch | horizontal swipe to rotate, tap to open | drag rotate, pinch zoom |
| Keyboard | Tab to focus, ←↑→↓ spin, Enter/Space open | ←↑→↓ spin, +/− zoom, 1–5 shapes, R reset, A auto-rotate, Esc close |

## 9. Accessibility and resilience
- The cube is `role="button"`, `tabindex="0"`, `aria-haspopup="dialog"`, with a descriptive label and a visible focus ring.
- The lab is a native modal `<dialog>`: focus is trapped, Esc goes through an animated close, focus returns to the cube, and the page scroll is locked (`html.lab-open`). A `close` listener cleans up if the browser force-closes the dialog.
- `prefers-reduced-motion`: no auto-spin, no inertia, no clip-path or morph animation (instant switches), and arrow keys step instead of fling.
- Without GSAP, both loops fall back to `requestAnimationFrame` and animations become instant.
- Without JS, the cube shows its static CSS pose.
