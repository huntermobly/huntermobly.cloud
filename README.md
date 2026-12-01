# huntermobly.cloud

Static, zero-build site showcasing GitHub security repos and GitHub projects.

- **Stack:** Tailwind CSS (Play CDN) + GSAP 3.15 / ScrollTrigger (CDN), vanilla JS
- **Edit content:** `assets/js/data.js` (GitHub security repos, capabilities, GitHub username, fallback repos)
- **Run locally:** `python3 -m http.server 8000` then open http://localhost:8000

## Interactive hero cube & Geometry Lab

- **Drag** (mouse) or **swipe sideways** (touch) to spin the cube with inertia. Keyboard: Tab to the cube, then use the arrow keys.
- **Click / tap / Enter** opens the full-screen **Geometry Lab** canvas: Cube, Sphere, Twist, Wave and a 4D Tesseract, plus live maths readouts.
- Lab controls: drag · pinch/wheel zoom · `1–5` shapes · `R` reset · `A` auto-rotate · `Esc` close.

| File | Purpose |
| --- | --- |
| `assets/js/math3d.js` | Quaternion / matrix helpers |
| `assets/js/hero-cube.js` | Hero cube interaction |
| `assets/js/geometry-lab.js` | Canvas renderer + custom geometry |
| `docs/hero-cube.md` | Full geometry & architecture documentation |
| `CHANGELOG.md` | Change history |
