/* =========================================================
   huntermobly.cloud — Geometry Lab (full-screen <canvas>)

   Opened by tapping the hero cube. A dependency-free software 3D renderer:
   - Procedural mesh: subdivided cube surface (V = 6N²+2, E = 12N², F = 6N²)
   - Custom shape functions blended with GSAP-tweened weights (morphing):
       cube · sphere (Nowell cube→sphere map) · twist · wave
   - 4D tesseract: rotation in the XW / ZW planes + 4D→3D perspective
   - Quaternion trackball, inertia, pinch / wheel zoom, keyboard
   - Depth-cued wireframe (painter-free: additive blending + depth buckets)
   - HiDPI aware (devicePixelRatio, capped at 2), ResizeObserver
   Full maths write-up: docs/hero-cube.md
   ========================================================= */
(function () {
  "use strict";

  const M = window.Math3D;
  if (!M) return;

  const hasGSAP = typeof window.gsap !== "undefined";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* =========================================================
     Geometry builders
     ========================================================= */

  /**
   * Surface lattice of the cube [-1,1]³ subdivided into N×N quads per face.
   * A lattice point (i,j,k) ∈ {0..N}³ is on the surface iff any coordinate is 0 or N.
   *   V = (N+1)³ − (N−1)³ = 6N² + 2
   * An axis-aligned edge between neighbours lies on the surface iff one of the
   * two OTHER coordinates is on the boundary →  E = 12N²,  F = 6N²,  χ = V − E + F = 2.
   */
  function buildSubdividedCube(N) {
    const S = N + 1;
    const key = (i, j, k) => (i * S + j) * S + k;
    const onB = (c) => c === 0 || c === N;
    const index = new Int32Array(S * S * S).fill(-1);
    const pos = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) for (let k = 0; k <= N; k++) {
      if (onB(i) || onB(j) || onB(k)) {
        index[key(i, j, k)] = pos.length / 3;
        pos.push((2 * i) / N - 1, (2 * j) / N - 1, (2 * k) / N - 1);
      }
    }
    const edges = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) for (let k = 0; k <= N; k++) {
      const a = index[key(i, j, k)];
      if (a < 0) continue;
      if (i < N && (onB(j) || onB(k))) edges.push(a, index[key(i + 1, j, k)]);
      if (j < N && (onB(i) || onB(k))) edges.push(a, index[key(i, j + 1, k)]);
      if (k < N && (onB(i) || onB(j))) edges.push(a, index[key(i, j, k + 1)]);
    }
    return { base: new Float32Array(pos), edges: new Uint32Array(edges), V: pos.length / 3, E: edges.length / 2, F: 6 * N * N };
  }

  /**
   * Tesseract (4-cube): vertices = all sign combinations of (±1,±1,±1,±1) → 16.
   * Two vertices share an edge iff they differ in exactly one coordinate,
   * i.e. their 4-bit codes differ by one bit (popcount(a ^ b) = 1) → 32 edges.
   */
  function buildTesseract() {
    const v = [];
    for (let n = 0; n < 16; n++) v.push(n & 1 ? 1 : -1, n & 2 ? 1 : -1, n & 4 ? 1 : -1, n & 8 ? 1 : -1);
    const e = [];
    for (let a = 0; a < 16; a++) for (let b = a + 1; b < 16; b++) {
      const x = a ^ b;
      if (x && (x & (x - 1)) === 0) e.push(a, b);
    }
    return { base4: new Float32Array(v), edges: new Uint32Array(e), V: 16, E: 32, F: 24, C: 8 };
  }

  /* =========================================================
     Shape functions  f(x, y, z, t) → out[3]
     Input: a point on the cube surface (each coord in [-1, 1]).
     ========================================================= */
  const SPHERE_R = 1.3; // so the sphere has a similar visual mass to the cube (corner = √3 ≈ 1.73)

  /** Philip Nowell's cube→sphere map: more uniform than normalize(p). |result| = 1 for surface points. */
  function cubeToSphere(x, y, z, o) {
    const x2 = x * x, y2 = y * y, z2 = z * z;
    o[0] = x * Math.sqrt(Math.max(0, 1 - y2 / 2 - z2 / 2 + (y2 * z2) / 3));
    o[1] = y * Math.sqrt(Math.max(0, 1 - x2 / 2 - z2 / 2 + (x2 * z2) / 3));
    o[2] = z * Math.sqrt(Math.max(0, 1 - x2 / 2 - y2 / 2 + (x2 * y2) / 3));
    return o;
  }

  const SHAPES = {
    cube: {
      label: "Cube",
      formula: "p ∈ ∂[−1,1]³ · N×N grid per face",
      fn(x, y, z, t, o) { o[0] = x; o[1] = y; o[2] = z; }
    },
    sphere: {
      label: "Sphere",
      formula: "x′ = x·√(1 − y²/2 − z²/2 + y²z²/3)  (cyclic)",
      fn(x, y, z, t, o) { cubeToSphere(x, y, z, o); o[0] *= SPHERE_R; o[1] *= SPHERE_R; o[2] *= SPHERE_R; }
    },
    twist: {
      label: "Twist",
      formula: "φ = y·(π/2)·sin(0.9t) ;  (x,z) ← R(φ)·(x,z)",
      fn(x, y, z, t, o) {
        const phi = y * (Math.PI / 2) * Math.sin(t * 0.9);
        const c = Math.cos(phi), s = Math.sin(phi);
        o[0] = x * c - z * s; o[1] = y; o[2] = x * s + z * c;
      }
    },
    wave: {
      label: "Wave",
      formula: "r = 1 + 0.16·sin(3θ + 1.5t)·sin(4φ)",
      fn(x, y, z, t, o) {
        cubeToSphere(x, y, z, o);
        const theta = Math.atan2(o[2], o[0]);                 // azimuth
        const phi = Math.acos(Math.max(-1, Math.min(1, o[1]))); // polar angle from +y
        const r = SPHERE_R * (1 + 0.16 * Math.sin(3 * theta + 1.5 * t) * Math.sin(4 * phi));
        o[0] *= r; o[1] *= r; o[2] *= r;
      }
    }
  };
  const MESH_KEYS = Object.keys(SHAPES);
  const TESSERACT_INFO = { label: "Tesseract", formula: "(x,y,z,w) ∈ {±1}⁴ → R_xw·R_zw → (x,y,z)·d/(d − w)" };

  /* =========================================================
     Colour ramp (back → front): violet → cyan → green
     ========================================================= */
  const C_BACK = [167, 139, 250], C_MID = [34, 211, 238], C_FRONT = [34, 245, 165];
  const BUCKETS = 7;
  const bucketColor = [];
  for (let b = 0; b < BUCKETS; b++) {
    const d = (b + 0.5) / BUCKETS;
    const [A, B, u] = d < 0.5 ? [C_BACK, C_MID, d / 0.5] : [C_MID, C_FRONT, (d - 0.5) / 0.5];
    const rgb = A.map((c, i) => Math.round(c + (B[i] - c) * u));
    bucketColor.push({ rgb: `rgb(${rgb.join(",")})`, alpha: 0.14 + 0.86 * d * d });
  }

  /* =========================================================
     Lab controller
     ========================================================= */
  const HOME_Q = M.qMul(M.qAxis(1, 0, 0, 22 * M.DEG), M.qAxis(0, 1, 0, 35 * M.DEG)); // = flipY(hero start)
  const HOME_D = 5;          // camera distance
  const FOV = 50 * M.DEG;    // vertical-ish field of view (applied to the shorter side)
  const D_MIN = 3, D_MAX = 11;
  const DAMPING = 2.6;
  const AUTO_SPIN = 0.35;    // rad/s about world Y

  let built = false, els = {}, ctx, dpr = 1, W = 0, H = 0;
  let mesh, tess, work, proj, tproj, bucketIdx, bucketLen;
  let q = HOME_Q.slice(), omega = [0, 0, 0], D = HOME_D, time = 0;
  let autoRotate = !reduceMotion;
  let current = "cube";
  const weights = { cube: 1, sphere: 0, twist: 0, wave: 0 };
  const mix = { mesh: 1, tess: 0, scale: 1 };
  let open = false, closing = false, onCloseCb = null, origin = { x: 0, y: 0 };
  let resetTween = null;
  const pointers = new Map();
  let pinch = null, lastMove = 0;
  let fps = 60, hudTimer = 0;

  const clampD = (d) => Math.max(D_MIN, Math.min(D_MAX, d));

  function build() {
    if (built) return true;
    const dlg = document.getElementById("geoLab");
    if (!dlg) return false;
    els = {
      dlg,
      canvas: document.getElementById("labCanvas"),
      close: document.getElementById("labClose"),
      shapes: document.getElementById("labShapes"),
      auto: document.getElementById("labAuto"),
      reset: document.getElementById("labReset"),
      name: document.getElementById("labShapeName"),
      formula: document.getElementById("labFormula"),
      stats: document.getElementById("labStats"),
      quat: document.getElementById("labQuat"),
      zoom: document.getElementById("labZoom"),
      fps: document.getElementById("labFps")
    };
    ctx = els.canvas.getContext("2d");

    // Mesh resolution: lighter on small screens
    const N = Math.min(window.innerWidth, window.innerHeight) < 600 ? 8 : 12;
    mesh = buildSubdividedCube(N);
    tess = buildTesseract();
    work = new Float32Array(mesh.V * 3);
    proj = new Float32Array(mesh.V * 3);
    tproj = new Float32Array(tess.V * 3);
    const maxE = Math.max(mesh.E, tess.E);
    bucketIdx = Array.from({ length: BUCKETS }, () => new Uint32Array(maxE));
    bucketLen = new Uint32Array(BUCKETS);

    // Shape buttons (toggle-button group)
    const keys = [...MESH_KEYS, "tesseract"];
    els.shapes.innerHTML = keys.map((k, i) =>
      `<button type="button" class="chip" data-shape="${k}" aria-pressed="${k === current}" title="Shortcut: ${i + 1}">${k === "tesseract" ? TESSERACT_INFO.label : SHAPES[k].label}</button>`).join("");
    els.shapes.addEventListener("click", (e) => { const b = e.target.closest("[data-shape]"); if (b) setShape(b.dataset.shape); });

    els.close.addEventListener("click", close);
    els.reset.addEventListener("click", resetView);
    els.auto.addEventListener("click", () => setAuto(!autoRotate));
    setAuto(autoRotate);

    dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); }); // Esc → animated close
    dlg.addEventListener("close", teardown); // safety net (e.g. browser close-watcher force-close)
    dlg.addEventListener("keydown", onKey);

    // Pointer interaction on the canvas (touch-action: none in CSS)
    const c = els.canvas;
    c.addEventListener("pointerdown", onDown);
    c.addEventListener("pointermove", onMove);
    c.addEventListener("pointerup", onUp);
    c.addEventListener("pointercancel", onUp);
    c.addEventListener("wheel", (e) => { e.preventDefault(); killReset(); D = clampD(D * Math.exp(e.deltaY * 0.0015)); }, { passive: false });

    // HiDPI-correct sizing
    const resize = () => {
      const r = c.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    if ("ResizeObserver" in window) new ResizeObserver(resize).observe(c);
    else window.addEventListener("resize", resize);
    els.resize = resize;

    built = true;
    return true;
  }

  /* ---------- Shapes / morph ---------- */
  function setShape(key, instant) {
    current = key;
    $$shapeButtons().forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.shape === key)));
    const info = key === "tesseract" ? TESSERACT_INFO : SHAPES[key];
    els.name.textContent = info.label;
    els.formula.textContent = info.formula;

    const targetW = {}; MESH_KEYS.forEach((k) => (targetW[k] = k === key ? 1 : 0));
    // Tesseract has a different topology (16 V / 32 E), so it cross-fades instead of morphing;
    // the mesh keeps its last weights while it fades out.
    const targetMix = key === "tesseract" ? { mesh: 0, tess: 1 } : { mesh: 1, tess: 0 };

    if (!hasGSAP || reduceMotion || instant) {
      if (key !== "tesseract") Object.assign(weights, targetW);
      Object.assign(mix, targetMix);
    } else {
      // Convex blend: Σ wᵢ = 1 throughout the tween, so the morph is a straight-line
      // interpolation of every vertex between the shapes.
      if (key !== "tesseract") gsap.to(weights, { ...targetW, duration: 1.1, ease: "power3.inOut", overwrite: true });
      gsap.to(mix, { ...targetMix, duration: 0.8, ease: "power2.inOut", overwrite: true });
      gsap.fromTo(mix, { scale: 0.92 }, { scale: 1, duration: 0.9, ease: "elastic.out(1, 0.5)" });
    }
    updateStats();
  }
  const $$shapeButtons = () => Array.from(els.shapes.querySelectorAll("[data-shape]"));

  function updateStats() {
    if (current === "tesseract") {
      els.stats.textContent = `V ${tess.V} · E ${tess.E} · F ${tess.F} · C ${tess.C} · χ = V−E+F−C = ${tess.V - tess.E + tess.F - tess.C}`;
    } else {
      els.stats.textContent = `V ${mesh.V} · E ${mesh.E} · F ${mesh.F} · χ = V−E+F = ${mesh.V - mesh.E + mesh.F}`;
    }
  }

  function setAuto(on) {
    autoRotate = on;
    els.auto.setAttribute("aria-pressed", String(on));
    els.auto.querySelector("span").textContent = on ? "Auto-rotate: on" : "Auto-rotate: off";
  }

  function killReset() { if (resetTween) { resetTween.kill(); resetTween = null; } }

  function resetView() {
    killReset();
    omega = [0, 0, 0];
    const from = q.slice(), d0 = D;
    if (!hasGSAP || reduceMotion) { q = HOME_Q.slice(); D = HOME_D; return; }
    const o = { t: 0 };
    resetTween = gsap.to(o, {
      t: 1, duration: 0.9, ease: "power3.inOut",
      onUpdate: () => { q = M.qSlerp(from, HOME_Q, o.t); D = d0 + (HOME_D - d0) * o.t; },
      onComplete: () => { resetTween = null; }
    });
  }

  /* ---------- Input ---------- */
  const radPerPx = () => (1.2 * Math.PI) / Math.max(Math.min(W, H), 1);

  function onDown(e) {
    killReset();
    try { els.canvas.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    omega = [0, 0, 0];
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, D };
    }
    els.canvas.classList.add("is-dragging");
  }

  function onMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size >= 2 && pinch) {
      // Pinch zoom: camera distance scales inversely with finger spread
      const [a, b] = [...pointers.values()];
      D = clampD((pinch.D * pinch.d) / (Math.hypot(a.x - b.x, a.y - b.y) || 1));
      return;
    }
    const now = performance.now();
    const dt = Math.max((now - (lastMove || now - 16)) / 1000, 1 / 240);
    lastMove = now;
    // Canvas world frame: x → right, y → UP, z → viewer. Screen dy is downward, so the
    // trackball axis is (dy, dx, 0) here (vs (−dy, dx, 0) in the y-down CSS frame).
    const k = radPerPx();
    const v = [dy * k, dx * k, 0];
    q = M.qNorm(M.qMul(M.qFromVec(v[0], v[1], v[2]), q));
    const a = 0.35;
    omega = omega.map((o, i) => o * (1 - a) + (v[i] / dt) * a);
  }

  function onUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) {
      els.canvas.classList.remove("is-dragging");
      if (performance.now() - lastMove > 80 || reduceMotion) omega = [0, 0, 0];
      const m = Math.hypot(...omega);
      if (m > 12) omega = omega.map((o) => (o * 12) / m);
      lastMove = 0;
    }
  }

  function onKey(e) {
    if (e.target && e.target.closest && e.target.closest("input, textarea")) return;
    const kick = 2;
    const arrows = { ArrowLeft: [0, -kick, 0], ArrowRight: [0, kick, 0], ArrowUp: [-kick, 0, 0], ArrowDown: [kick, 0, 0] };
    if (arrows[e.key]) {
      e.preventDefault(); killReset();
      if (reduceMotion) { const s = arrows[e.key].map((n) => n * 0.08); q = M.qNorm(M.qMul(M.qFromVec(...s), q)); }
      else omega = omega.map((o, i) => o + arrows[e.key][i]);
    } else if (e.key === "+" || e.key === "=") { D = clampD(D * 0.9); }
    else if (e.key === "-" || e.key === "_") { D = clampD(D * 1.1); }
    else if (/^[1-5]$/.test(e.key)) { setShape([...MESH_KEYS, "tesseract"][+e.key - 1]); }
    else if (e.key === "r" || e.key === "R") { resetView(); }
    else if (e.key === "a" || e.key === "A") { setAuto(!autoRotate); }
  }

  /* =========================================================
     Render loop
     ========================================================= */
  const tmp = [0, 0, 0];
  const R = new Float64Array(9);

  function tick(dt) {
    time += dt;
    fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;

    // Integrate inertia + auto-rotate when not dragging: q ← q(ω·dt) ⊗ q
    if (pointers.size === 0 && !resetTween) {
      const spin = autoRotate ? AUTO_SPIN : 0;
      const wx = omega[0], wy = omega[1] + spin, wz = omega[2];
      if (wx || wy || wz) q = M.qNorm(M.qMul(M.qFromVec(wx * dt, wy * dt, wz * dt), q));
      const decay = Math.exp(-DAMPING * dt);
      omega = [omega[0] * decay, omega[1] * decay, omega[2] * decay];
    }

    M.qToMat3(q, R);
    ctx.clearRect(0, 0, W, H);
    // Focal length from FOV on the shorter side: f = (min(W,H)/2) / tan(FOV/2)
    const f = Math.min(W, H) / 2 / Math.tan(FOV / 2);
    const cx = W / 2, cy = H / 2;

    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";

    if (mix.mesh > 0.01) {
      blendMesh();
      projectAll(work, proj, mesh.V, f, cx, cy, mix.scale);
      drawEdges(mesh.edges, mesh.E, proj, mix.mesh, true);
    }
    if (mix.tess > 0.01) {
      projectTesseract(f, cx, cy);
      drawEdges(tess.edges, tess.E, tproj, mix.tess, true, 1.6);
    }

    ctx.globalCompositeOperation = "source-over";
    drawGizmo();

    hudTimer += dt;
    if (hudTimer > 0.25) { hudTimer = 0; updateHud(); }
  }

  /** v = Σ wᵢ · fᵢ(p)  for every base vertex p (only shapes with non-zero weight are evaluated). */
  function blendMesh() {
    const active = MESH_KEYS.filter((k) => weights[k] > 0.001);
    const base = mesh.base;
    for (let i = 0, n = mesh.V * 3; i < n; i += 3) {
      const x = base[i], y = base[i + 1], z = base[i + 2];
      let ox = 0, oy = 0, oz = 0;
      for (let s = 0; s < active.length; s++) {
        const w = weights[active[s]];
        SHAPES[active[s]].fn(x, y, z, time, tmp);
        ox += tmp[0] * w; oy += tmp[1] * w; oz += tmp[2] * w;
      }
      work[i] = ox; work[i + 1] = oy; work[i + 2] = oz;
    }
  }

  /**
   * Rotate (R·v) then perspective-project:  s = f / (D − z′),  screen = (cx + x′s, cy − y′s)
   * (minus on y because canvas y grows downward). Stores depth z′ for colouring.
   */
  function projectAll(src, dst, count, f, cx, cy, scale) {
    for (let i = 0, n = count * 3; i < n; i += 3) {
      const x = src[i] * scale, y = src[i + 1] * scale, z = src[i + 2] * scale;
      const rx = R[0] * x + R[1] * y + R[2] * z;
      const ry = R[3] * x + R[4] * y + R[5] * z;
      const rz = R[6] * x + R[7] * y + R[8] * z;
      const s = f / Math.max(D - rz, 0.1);
      dst[i] = cx + rx * s; dst[i + 1] = cy - ry * s; dst[i + 2] = rz;
    }
  }

  /**
   * Tesseract: rotate in the XW and ZW planes (rotations that only exist in 4D),
   * then a 4D→3D perspective divide with the "4D camera" at w = d:  k = d / (d − w).
   */
  const tess3 = new Float32Array(16 * 3);
  function projectTesseract(f, cx, cy) {
    const a = time * 0.6, b = time * 0.37;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const d = 3, k0 = 0.62;
    const v = tess.base4;
    for (let i = 0; i < 16; i++) {
      let x = v[i * 4], y = v[i * 4 + 1], z = v[i * 4 + 2], w = v[i * 4 + 3];
      // XW plane
      const x1 = x * ca - w * sa, w1 = x * sa + w * ca;
      // ZW plane
      const z1 = z * cb - w1 * sb, w2 = z * sb + w1 * cb;
      const k = (k0 * d) / (d - w2);
      tess3[i * 3] = x1 * k; tess3[i * 3 + 1] = y * k; tess3[i * 3 + 2] = z1 * k;
    }
    projectAll(tess3, tproj, 16, f, cx, cy, mix.scale * 1.25);
  }

  /** Bucket edges by mean depth so each bucket is one path/stroke (few state changes, cheap). */
  function drawEdges(edges, E, P, alpha, glow, width = 1) {
    const RM = 2.1; // depth range ≈ ±max radius
    bucketLen.fill(0);
    for (let e = 0; e < E; e++) {
      const a = edges[e * 2] * 3, b = edges[e * 2 + 1] * 3;
      const z = (P[a + 2] + P[b + 2]) / 2;
      let t = (z + RM) / (2 * RM); t = t < 0 ? 0 : t > 0.999 ? 0.999 : t;
      const bk = (t * BUCKETS) | 0;
      bucketIdx[bk][bucketLen[bk]++] = e;
    }
    const passes = glow ? [[3.6 * width, 0.16], [1.1 * width, 1]] : [[1.1 * width, 1]];
    for (const [lw, pa] of passes) {
      ctx.lineWidth = lw;
      for (let bk = 0; bk < BUCKETS; bk++) {
        const n = bucketLen[bk];
        if (!n) continue;
        const list = bucketIdx[bk];
        ctx.beginPath();
        for (let j = 0; j < n; j++) {
          const e = list[j], a = edges[e * 2] * 3, b = edges[e * 2 + 1] * 3;
          ctx.moveTo(P[a], P[a + 1]); ctx.lineTo(P[b], P[b + 1]);
        }
        ctx.strokeStyle = bucketColor[bk].rgb;
        ctx.globalAlpha = bucketColor[bk].alpha * pa * alpha;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Orientation gizmo: the columns of R are the object's local x/y/z axes in world space. */
  function drawGizmo() {
    const r = Math.min(34, Math.min(W, H) * 0.06), ox = W - r - 18, oy = r + 18;
    const axes = [
      { v: [R[0], R[3], R[6]], c: "#fb7185", l: "x" },
      { v: [R[1], R[4], R[7]], c: "#22f5a5", l: "y" },
      { v: [R[2], R[5], R[8]], c: "#22d3ee", l: "z" }
    ].sort((a, b) => a.v[2] - b.v[2]); // back → front
    ctx.font = "10px 'JetBrains Mono', ui-monospace, monospace";
    ctx.lineWidth = 2;
    for (const a of axes) {
      const ex = ox + a.v[0] * r, ey = oy - a.v[1] * r;
      ctx.globalAlpha = 0.45 + 0.55 * (a.v[2] + 1) / 2;
      ctx.strokeStyle = ctx.fillStyle = a.c;
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.fillText(a.l, ex + (a.v[0] >= 0 ? 4 : -10), ey + (a.v[1] >= 0 ? -4 : 10));
    }
    ctx.globalAlpha = 1;
  }

  function updateHud() {
    const f = (n) => (n >= 0 ? " " : "") + n.toFixed(3);
    els.quat.textContent = `q = [${f(q[0])}, ${f(q[1])}, ${f(q[2])}, ${f(q[3])}]`;
    els.zoom.textContent = `d = ${D.toFixed(2)} · fov ${Math.round(FOV / M.DEG)}°`;
    els.fps.textContent = `${Math.round(fps)} fps`;
  }

  /* Loop (GSAP ticker or rAF) */
  let raf = 0, last = 0;
  const gsapTick = (t, deltaTime) => tick(Math.min(deltaTime, 64) / 1000);
  const rafTick = (t) => { tick(Math.min(t - last, 64) / 1000); last = t; raf = requestAnimationFrame(rafTick); };
  const startLoop = () => { if (hasGSAP) gsap.ticker.add(gsapTick); else { last = performance.now(); raf = requestAnimationFrame(rafTick); } };
  const stopLoop = () => { if (hasGSAP) gsap.ticker.remove(gsapTick); else cancelAnimationFrame(raf); };

  /* =========================================================
     Open / close (GSAP clip-path "portal" from the tap point)
     ========================================================= */
  const coverRadius = (x, y) => Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

  function openLab(opts = {}) {
    if (open || !build()) return;
    open = true; closing = false;
    onCloseCb = opts.onClose || null;
    origin = { x: opts.x ?? window.innerWidth / 2, y: opts.y ?? window.innerHeight / 2 };
    q = opts.orientation ? opts.orientation.slice() : HOME_Q.slice();
    omega = [0, 0, 0]; D = HOME_D; time = 0;
    setShape("cube", true);

    document.documentElement.classList.add("lab-open");
    els.dlg.showModal();
    els.resize();
    startLoop();
    els.close.focus({ preventScroll: true });

    if (hasGSAP && !reduceMotion) {
      const { x, y } = origin, r = coverRadius(x, y);
      gsap.fromTo(els.dlg, { clipPath: `circle(0px at ${x}px ${y}px)` },
        { clipPath: `circle(${r}px at ${x}px ${y}px)`, duration: 0.75, ease: "power3.inOut", overwrite: true,
          onComplete: () => { els.dlg.style.clipPath = "none"; } });
      gsap.fromTo(els.dlg.querySelectorAll(".lab-anim"), { y: 18, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.5, delay: 0.35, stagger: 0.07, ease: "power3.out", clearProps: "transform,opacity" });
      gsap.fromTo(mix, { scale: 0.55 }, { scale: 1, duration: 1.1, ease: "power3.out" });
    }
  }

  /** Idempotent cleanup — also runs if the browser force-closes the dialog. */
  function teardown() {
    if (!open) return;
    open = false; closing = false;
    if (els.dlg.open) els.dlg.close();
    els.dlg.style.clipPath = "";
    document.documentElement.classList.remove("lab-open");
    stopLoop();
    pointers.clear(); pinch = null; killReset();
    const cb = onCloseCb; onCloseCb = null;
    if (cb) cb(q.slice());
  }

  function close() {
    if (!open || closing) return;
    closing = true;
    const finish = teardown;
    if (hasGSAP && !reduceMotion) {
      const { x, y } = origin, r = coverRadius(x, y);
      gsap.fromTo(els.dlg, { clipPath: `circle(${r}px at ${x}px ${y}px)` },
        { clipPath: `circle(0px at ${x}px ${y}px)`, duration: 0.55, ease: "power3.in", overwrite: true, onComplete: finish });
    } else finish();
  }

  window.GeometryLab = { open: openLab, close, isOpen: () => open };
})();
