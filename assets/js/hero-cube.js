/* =========================================================
   huntermobly.cloud — interactive hero cube (CSS 3D)

   - Orientation is a unit quaternion, written to the cube as matrix3d().
     That gives gimbal-free "trackball" rotation: a drag always turns the
     cube the way the finger moves on screen, at any orientation.
   - Drag / swipe with inertia (exponential decay of angular velocity).
   - Auto-spin about the tilted vertical axis (same look as before).
   - Tap / click / Enter / Space → opens the Geometry Lab (geometry-lab.js).
   - Arrow keys nudge the cube.
   - Pauses its loop while the hero is off-screen or the lab is open.
   ========================================================= */
(function () {
  "use strict";

  const M = window.Math3D;
  if (!M) return;

  const hasGSAP = typeof window.gsap !== "undefined";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ---- Tunables ---- */
  const TILT = -22 * M.DEG;            // initial pitch (matches the original design)
  const YAW = 35 * M.DEG;              // initial yaw
  const SPIN = reduceMotion ? 0 : (2 * Math.PI) / 20; // rad/s → 1 turn per 20 s, as before
  const DAMPING = 3.2;                 // 1/s — velocity halves every ln2/3.2 ≈ 0.22 s
  const MAX_OMEGA = 14;                // rad/s clamp so a flick can't go crazy
  const TAP_SLOP = 8;                  // px — less movement than this counts as a tap
  const TAP_MS = 500;

  /* Tick helper: GSAP's ticker when available, rAF otherwise. cb(dtSeconds) */
  function createLoop(cb) {
    let running = false, raf = 0, last = 0;
    const gsapTick = (time, deltaTime) => cb(Math.min(deltaTime, 64) / 1000);
    const rafTick = (t) => { cb(Math.min(t - last, 64) / 1000); last = t; raf = requestAnimationFrame(rafTick); };
    return {
      start() {
        if (running) return; running = true;
        if (hasGSAP) gsap.ticker.add(gsapTick);
        else { last = performance.now(); raf = requestAnimationFrame(rafTick); }
      },
      stop() {
        if (!running) return; running = false;
        if (hasGSAP) gsap.ticker.remove(gsapTick); else cancelAnimationFrame(raf);
      }
    };
  }

  function init() {
    const scene = document.getElementById("scene");
    const cube = document.getElementById("cube");
    const hint = document.getElementById("cubeHint");
    if (!scene || !cube) return;

    if (hint) hint.textContent = canHover ? "Drag to rotate · Click to open lab" : "Swipe to rotate · Tap to open lab";

    /* ---- State ---- */
    // CSS composes transform lists left→right, so "rotateX(-22deg) rotateY(35deg)" = Rx · Ry = q(x) ⊗ q(y)
    let q = M.qMul(M.qAxis(1, 0, 0, TILT), M.qAxis(0, 1, 0, YAW));
    // Spin axis = world Y tilted by the initial pitch → the cube keeps spinning "upright"
    const spinAxis = M.qRotate(M.qAxis(1, 0, 0, TILT), [0, 1, 0]);
    let omega = [0, 0, 0];   // angular velocity vector (rad/s), screen space
    let drag = null;         // active pointer info
    let dirty = true;

    const apply = () => { cube.style.transform = M.qToCss(q); dirty = false; };

    const loop = createLoop((dt) => {
      if (!drag) {
        // Integrate auto-spin + inertia:  q ← q(ω·dt) ⊗ q   (pre-multiply = rotate in screen space)
        const wx = omega[0], wy = omega[1], wz = omega[2];
        const sx = spinAxis[0] * SPIN, sy = spinAxis[1] * SPIN, sz = spinAxis[2] * SPIN;
        if (Math.hypot(wx + sx, wy + sy, wz + sz) < 1e-4) { if (dirty) apply(); return; } // at rest → no DOM writes
        q = M.qNorm(M.qMul(M.qFromVec((wx + sx) * dt, (wy + sy) * dt, (wz + sz) * dt), q));
        // Exponential decay: ω(t) = ω₀·e^(−k·t). Frame-rate independent.
        const decay = reduceMotion ? 0 : Math.exp(-DAMPING * dt);
        omega = [wx * decay, wy * decay, wz * decay];
        dirty = true;
      }
      if (dirty) apply();
    });

    /* ---- Pointer: drag / swipe / tap ---- */
    // Radians per pixel: dragging across the whole scene ≈ half a turn
    const radPerPx = () => Math.PI / Math.max(scene.clientWidth, 1);

    scene.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), t: performance.now(), moved: 0 };
      omega = [0, 0, 0];
      scene.classList.add("is-dragging");
      try { scene.setPointerCapture(e.pointerId); } catch (_) {}
    });

    scene.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const now = performance.now();
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      const dt = Math.max((now - drag.t) / 1000, 1 / 240);
      drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0));
      drag.x = e.clientX; drag.y = e.clientY; drag.t = now;

      // CSS frame: x → right, y → DOWN, z → viewer.
      // Moving the pointer by (dx, dy) rotates about the axis perpendicular to the motion
      // in the screen plane: axis = (−dy, dx, 0), angle = |d|·k   (see docs/hero-cube.md §2)
      const k = radPerPx();
      const v = [-dy * k, dx * k, 0];
      q = M.qNorm(M.qMul(M.qFromVec(v[0], v[1], v[2]), q));
      dirty = true;

      // Low-pass filtered velocity estimate for the throw (inertia)
      const a = 0.35;
      omega = omega.map((o, i) => o * (1 - a) + (v[i] / dt) * a);
    });

    const release = (e, cancelled) => {
      if (!drag || e.pointerId !== drag.id) return;
      const isTap = !cancelled && drag.moved < TAP_SLOP && performance.now() - drag.t0 < TAP_MS;
      // If the pointer was held still before release, don't fling
      if (performance.now() - drag.t > 80) omega = [0, 0, 0];
      const mag = Math.hypot(omega[0], omega[1], omega[2]);
      if (mag > MAX_OMEGA) omega = omega.map((o) => (o * MAX_OMEGA) / mag);
      if (reduceMotion) omega = [0, 0, 0];
      drag = null;
      scene.classList.remove("is-dragging");
      if (isTap) openLab(e.clientX, e.clientY);
    };
    scene.addEventListener("pointerup", (e) => release(e, false));
    // Fired when the browser takes over a vertical swipe for page scrolling (touch-action: pan-y)
    scene.addEventListener("pointercancel", (e) => release(e, true));

    /* ---- Keyboard ---- */
    scene.addEventListener("keydown", (e) => {
      const kick = 2.4; // rad/s impulse
      const map = { ArrowLeft: [0, -kick, 0], ArrowRight: [0, kick, 0], ArrowUp: [kick, 0, 0], ArrowDown: [-kick, 0, 0] };
      if (map[e.key]) {
        e.preventDefault();
        if (reduceMotion) { const s = map[e.key].map((n) => n * 0.06); q = M.qNorm(M.qMul(M.qFromVec(s[0], s[1], s[2]), q)); dirty = true; apply(); }
        else omega = omega.map((o, i) => o + map[e.key][i]);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const r = scene.getBoundingClientRect();
        openLab(r.left + r.width / 2, r.top + r.height / 2);
      }
    });

    /* ---- Lab hand-off ---- */
    function openLab(x, y) {
      if (!window.GeometryLab) return;
      loop.stop();
      window.GeometryLab.open({
        x, y,
        orientation: M.qFlipY(q),           // CSS (y-down) → canvas (y-up) frame
        onClose(labQ) {
          if (labQ) { q = M.qFlipY(labQ); apply(); } // the hero cube keeps the lab's final orientation
          omega = [0, 0, 0];
          if (visible) loop.start();
          scene.focus({ preventScroll: true });
        }
      });
    }

    /* ---- Only animate while visible ---- */
    let visible = true;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([en]) => {
        visible = en.isIntersecting;
        const labOpen = window.GeometryLab && window.GeometryLab.isOpen();
        if (visible && !labOpen) loop.start(); else loop.stop();
      }).observe(scene);
    }

    apply();
    loop.start();
  }

  window.HeroCube = { init };
})();
