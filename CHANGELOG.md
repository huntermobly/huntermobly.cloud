# Changelog

## [Unreleased] — 2026-12-01 · Interactive hero cube + Geometry Lab

### Added
- **`assets/js/math3d.js`**: dependency-free quaternion kit (`qAxis`, `qFromVec`, `qMul`, `qNorm`, `qSlerp`, `qToMat3`, `qToCss`, `qRotate`, `qFlipY`).
- **`assets/js/hero-cube.js`**: the hero cube now uses quaternion "trackball" rotation written as `matrix3d()`. Supports mouse drag, touch swipe with inertia, auto-spin about the tilted axis, tap/click to open the lab, arrow keys, and Enter/Space. The loop pauses when the cube is off-screen, the lab is open, or the cube is at rest.
- **`assets/js/geometry-lab.js`**: full-screen canvas "Geometry Lab":
  - Procedural subdivided cube (V = 6N²+2, E = 12N², F = 6N²).
  - Custom shapes morphed with GSAP weights: Cube, Sphere (Nowell map), Twist, Wave.
  - 4D Tesseract (XW/ZW rotations plus 4D→3D perspective).
  - Depth-cued additive wireframe, orientation gizmo, live HUD (V/E/F/χ, quaternion, camera distance, FPS) and the formula of the current shape.
  - Drag with inertia, pinch and wheel zoom, keyboard shortcuts, slerp reset, auto-rotate toggle.
  - HiDPI canvas with ResizeObserver; mesh resolution adapts to screen size.
  - GSAP clip-path "portal" open/close animation starting from the tap point.
- **Hero inner core**: a nested CSS-3D cube at 0.42× scale, the tesseract's 3D shadow.
- **Hero hint pill** that adapts to input type ("Drag… Click" on desktop, "Swipe… Tap" on touch).
- **Native `<dialog id="geoLab">`** markup in `index.html`.
- **`docs/hero-cube.md`**: full maths and architecture write-up.
- **`CHANGELOG.md`** (this file).

### Changed
- **GSAP CDN** bumped from 3.12.5 to **3.15.1**, still pinned to an exact version (gsap + ScrollTrigger).
- **`index.html`**:
  - The cube scene is now focusable (`role="button"`, `tabindex="0"`, ARIA label, focus ring).
  - `aria-hidden` moved from `#heroVisual` to the decorative inner layers.
  - The scene and hint are wrapped in a centred column.
  - New scripts added: `math3d.js`, `hero-cube.js`, `geometry-lab.js`.
- **`assets/css/styles.css`**:
  - The five fixed cube-size breakpoints are replaced with fluid `clamp(min(vw, svh))` sizing (with a vh fallback).
  - New rules: `touch-action: pan-y` on the scene, grab/grabbing cursors, hover/focus face glow, core styles, `.geo-lab` dialog reset, `html.lab-open` scroll lock, `.chip[aria-pressed]`.
  - Face background alpha lowered from 0.85 to 0.62 so the core shows through.
- **`assets/js/main.js`** (`initHero`):
  - The GSAP `rotateY` spin and the float tween on `#cube` are removed; orientation is now owned by `hero-cube.js`.
  - The float tween moved to `#tiltWrap`.
  - `initHero()` now calls `HeroCube.init()`.
- **`README.md`**: documents the new files and controls.

### Removed
- Fixed per-breakpoint `--cube` media queries, replaced by fluid sizing.
