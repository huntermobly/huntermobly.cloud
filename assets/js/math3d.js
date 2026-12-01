/* =========================================================
   huntermobly.cloud — tiny 3D math kit (no dependencies)
   Shared by the hero cube (CSS 3D) and the Geometry Lab (canvas).

   Conventions
   - Quaternions are arrays [w, x, y, z] (unit length = pure rotation).
   - Rotation matrices are row-major Float64Array(9) for column vectors:
       v' = R · v
   - Angles are radians unless a name ends in "Deg".
   ========================================================= */
(function () {
  "use strict";

  const DEG = Math.PI / 180;

  /** Quaternion for a rotation of `rad` about axis (ax, ay, az). Axis is normalised here. */
  function qAxis(ax, ay, az, rad) {
    const len = Math.hypot(ax, ay, az) || 1;
    const s = Math.sin(rad / 2) / len;
    return [Math.cos(rad / 2), ax * s, ay * s, az * s];
  }

  /**
   * Quaternion from a rotation vector v = axis * angle (|v| = angle in rad).
   * Used for drag deltas and angular velocity integration: q(ω·dt).
   */
  function qFromVec(vx, vy, vz) {
    const angle = Math.hypot(vx, vy, vz);
    if (angle < 1e-9) return [1, 0, 0, 0];
    return qAxis(vx, vy, vz, angle);
  }

  /** Hamilton product a ⊗ b (apply b first, then a). */
  function qMul(a, b) {
    const [aw, ax, ay, az] = a, [bw, bx, by, bz] = b;
    return [
      aw * bw - ax * bx - ay * by - az * bz,
      aw * bx + ax * bw + ay * bz - az * by,
      aw * by - ax * bz + ay * bw + az * bx,
      aw * bz + ax * by - ay * bx + az * bw
    ];
  }

  /** Re-normalise to fight floating point drift after many multiplications. */
  function qNorm(q) {
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  }

  /** Spherical linear interpolation along the shortest arc. */
  function qSlerp(a, b, t) {
    let [bw, bx, by, bz] = b;
    let cos = a[0] * bw + a[1] * bx + a[2] * by + a[3] * bz;
    if (cos < 0) { cos = -cos; bw = -bw; bx = -bx; by = -by; bz = -bz; } // q and -q are the same rotation
    if (cos > 0.9995) { // nearly parallel → lerp + normalise avoids division by ~0
      return qNorm([a[0] + (bw - a[0]) * t, a[1] + (bx - a[1]) * t, a[2] + (by - a[2]) * t, a[3] + (bz - a[3]) * t]);
    }
    const theta = Math.acos(cos), sin = Math.sin(theta);
    const wa = Math.sin((1 - t) * theta) / sin, wb = Math.sin(t * theta) / sin;
    return [a[0] * wa + bw * wb, a[1] * wa + bx * wb, a[2] * wa + by * wb, a[3] * wa + bz * wb];
  }

  /** Unit quaternion → 3×3 rotation matrix (row-major). Writes into `out` if given. */
  function qToMat3(q, out) {
    const [w, x, y, z] = q;
    const m = out || new Float64Array(9);
    const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
    m[0] = 1 - 2 * (yy + zz); m[1] = 2 * (xy - wz);     m[2] = 2 * (xz + wy);
    m[3] = 2 * (xy + wz);     m[4] = 1 - 2 * (xx + zz); m[5] = 2 * (yz - wx);
    m[6] = 2 * (xz - wy);     m[7] = 2 * (yz + wx);     m[8] = 1 - 2 * (xx + yy);
    return m;
  }

  /**
   * Unit quaternion → CSS `matrix3d()` string.
   * CSS matrix3d takes 16 numbers in COLUMN-major order, so the
   * row-major 3×3 is transposed while it is written out.
   */
  function qToCss(q) {
    const m = qToMat3(q);
    const f = (n) => (Math.abs(n) < 1e-10 ? 0 : +n.toFixed(6));
    return `matrix3d(${f(m[0])},${f(m[3])},${f(m[6])},0,${f(m[1])},${f(m[4])},${f(m[7])},0,${f(m[2])},${f(m[5])},${f(m[8])},0,0,0,0,1)`;
  }

  /** Rotate vector v by quaternion q (via the matrix — cheaper when reused). */
  function qRotate(q, v) {
    const m = qToMat3(q);
    return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  }

  /**
   * Convert an orientation between the CSS frame (y points DOWN) and the
   * canvas/math frame (y points UP). Mirroring the y axis is the conjugation
   * S·R·S with S = diag(1,-1,1). For a quaternion that flips the sign of
   * the x and z components: (w, x, y, z) → (w, −x, y, −z). It is its own inverse.
   */
  const qFlipY = (q) => [q[0], -q[1], q[2], -q[3]];

  window.Math3D = { DEG, qAxis, qFromVec, qMul, qNorm, qSlerp, qToMat3, qToCss, qRotate, qFlipY };
})();
