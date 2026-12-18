#!/usr/bin/env node
/**
 * Core Web Vitals evaluator (LCP · CLS · INP) across responsive breakpoints.
 *
 * Usage:
 *   node scripts/web-vitals-check.mjs index.html [about.html ...] [options]
 *
 * Options:
 *   --runs <n>        Page loads per breakpoint; the median is reported (default 3)
 *   --throttle        Emulate a mid-tier mobile device: 4x CPU slowdown + "Slow 4G" network
 *   --only <groups>   Comma list of groups: mobile,tablet,laptop,desktop (default: all)
 *   --widths <list>   Comma list of widths to test, e.g. 375,1440 (default: all)
 *   --root <dir>      Directory served as the web root (default: current directory)
 *   --json <file>     Also write the full raw results to a JSON file
 *   --gpu             Render with ANGLE/Vulkan instead of Chromium's default software
 *                     renderer (SwiftShader). Both are CPU renderers when no GPU is exposed.
 *   --help            Show this help
 *
 * How it works (no sandbox/VM/container, no visible window):
 *   1. A tiny built-in Node HTTP server serves the files from --root on 127.0.0.1.
 *   2. Playwright drives one *headless* Chromium process; each breakpoint × run gets a
 *      brand-new, isolated browser context (empty cache, exact viewport, DPR, touch).
 *   3. Metrics are measured twice, independently, inside the page:
 *        a) Google's official `web-vitals` library (the reference implementation)
 *        b) a raw PerformanceObserver implementation written here
 *      A result is only marked "verified" when both agree and sanity checks pass.
 *   4. INP needs real input: the script performs trusted taps/clicks/key presses on
 *      the page's interactive elements via the Chrome DevTools Protocol.
 *
 * Exit code: 0 when every breakpoint passes and is verified, 1 otherwise, 2 on usage error.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);

// ───────────────────────────── Configuration ─────────────────────────────

/** Budgets requested for this project (pass = value ≤ budget). */
const BUDGETS = {
  LCP: 1500, // ms
  CLS: 0.1, // unitless
  INP: 100, // ms
};

/** Breakpoints to test. Heights are typical for each device class. */
const BREAKPOINTS = [
  { group: 'mobile', label: 'Mobile / XS', width: 320, height: 568, mobile: true, dpr: 2 },
  { group: 'mobile', label: 'Mobile / XS', width: 375, height: 667, mobile: true, dpr: 2 },
  { group: 'mobile', label: 'Mobile / XS', width: 480, height: 854, mobile: true, dpr: 2 },
  { group: 'tablet', label: 'Tablet / S–M', width: 768, height: 1024, mobile: true, dpr: 2 },
  { group: 'tablet', label: 'Tablet / S–M', width: 820, height: 1180, mobile: true, dpr: 2 },
  { group: 'tablet', label: 'Tablet / S–M', width: 1024, height: 1366, mobile: true, dpr: 2 },
  { group: 'laptop', label: 'Laptop / L', width: 1024, height: 768, mobile: false, dpr: 1 },
  { group: 'laptop', label: 'Laptop / L', width: 1200, height: 800, mobile: false, dpr: 1 },
  { group: 'laptop', label: 'Laptop / L', width: 1280, height: 800, mobile: false, dpr: 1 },
  { group: 'laptop', label: 'Laptop / L', width: 1366, height: 768, mobile: false, dpr: 1 },
  { group: 'desktop', label: 'Desktop / XL', width: 1440, height: 900, mobile: false, dpr: 1 },
  { group: 'desktop', label: 'Desktop / XL', width: 1920, height: 1080, mobile: false, dpr: 1 },
];

/** Max number of simulated interactions per page load (for INP). */
const MAX_INTERACTIONS = 8;

/** Tolerances used when cross-checking web-vitals against the raw observer. */
const TOLERANCE = { LCP: 1, CLS: 0.0001, INP: 8 };

/** Idle frame interval above which rendering speed is flagged (≈ 20 fps). */
const SLOW_FRAME_MS = 50;

// ───────────────────────────── CLI parsing ─────────────────────────────

function parseArgs(argv) {
  const opts = { pages: [], runs: 3, throttle: false, only: null, widths: null, root: process.cwd(), json: null, gpu: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) usageError(`Missing value for ${a}`);
      return v;
    };
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--runs') opts.runs = Number.parseInt(next(), 10);
    else if (a === '--throttle') opts.throttle = true;
    else if (a === '--only') opts.only = next().split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    else if (a === '--widths') opts.widths = next().split(',').map((s) => Number.parseInt(s, 10));
    else if (a === '--root') opts.root = path.resolve(next());
    else if (a === '--json') opts.json = path.resolve(next());
    else if (a === '--gpu') opts.gpu = true;
    else if (a.startsWith('--')) usageError(`Unknown option ${a}`);
    else opts.pages.push(a);
  }
  if (!Number.isInteger(opts.runs) || opts.runs < 1) usageError('--runs must be a positive integer');
  if (opts.widths && opts.widths.some((w) => !Number.isInteger(w) || w <= 0)) usageError('--widths must be positive integers');
  if (opts.only) {
    const valid = new Set(BREAKPOINTS.map((b) => b.group));
    const bad = opts.only.filter((g) => !valid.has(g));
    if (bad.length) usageError(`Unknown group(s) in --only: ${bad.join(', ')} (valid: ${[...valid].join(', ')})`);
  }
  return opts;
}

function usageError(msg) {
  console.error(`Error: ${msg}\nRun with --help for usage.`);
  process.exit(2);
}

function printHelp() {
  const src = fs.readFileSync(new URL(import.meta.url), 'utf8');
  const doc = src.match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, '').trim();
  console.log(doc);
}

// ───────────────────────────── Terminal formatting ─────────────────────────────

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const c = { green: paint('32'), red: paint('31'), yellow: paint('33'), cyan: paint('36'), dim: paint('2'), bold: paint('1') };
// eslint-disable-next-line no-control-regex
const visibleLength = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '').length;
const pad = (s, n) => String(s) + ' '.repeat(Math.max(0, n - visibleLength(s)));

function table(headers, rows) {
  const widths = headers.map((h, i) => Math.max(visibleLength(h), ...rows.map((r) => visibleLength(r[i]))));
  const line = (l, m, r) => l + widths.map((w) => '─'.repeat(w + 2)).join(m) + r;
  const row = (cells) => '│' + cells.map((cell, i) => ` ${pad(cell, widths[i])} `).join('│') + '│';
  return [line('┌', '┬', '┐'), row(headers.map((h) => c.bold(h))), line('├', '┼', '┤'), ...rows.map(row), line('└', '┴', '┘')].join('\n');
}

const fmt = {
  LCP: (v) => (v == null ? 'n/a' : `${(v / 1000).toFixed(3)} s`),
  CLS: (v) => (v == null ? 'n/a' : v.toFixed(4)),
  INP: (v) => (v == null ? 'n/a' : `${Math.round(v)} ms`),
};
const passes = (metric, v) => v != null && v <= BUDGETS[metric];
const colorMetric = (metric, v) => (v == null ? c.yellow(fmt[metric](v)) : passes(metric, v) ? c.green(fmt[metric](v)) : c.red(fmt[metric](v)));

// ───────────────────────────── Static file server ─────────────────────────────

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json',
  '.mp4': 'video/mp4', '.webm': 'video/webm',
};

function startServer(root) {
  const missing = new Set();
  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    let file = path.normalize(path.join(root, pathname));
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (err, data) => {
      if (err) {
        if (pathname !== '/favicon.ico') missing.add(pathname);
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, missing }));
  });
}

// ───────────────────────────── In-page instrumentation ─────────────────────────────

/**
 * Injected before any page script runs. Sets up:
 *   - window.__wv   : values reported by the official web-vitals library
 *   - window.__raw  : raw PerformanceObserver entries for the independent cross-check
 */
function instrumentationScript() {
  // ---- (b) raw observers -------------------------------------------------
  const raw = { lcp: [], shifts: [], events: [], observers: [] };
  window.__raw = raw;
  const describe = (el) => {
    if (!el || !el.tagName) return null;
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    else if (typeof el.className === 'string' && el.className.trim()) s += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    return s;
  };
  const observe = (handler, init) => {
    const po = new PerformanceObserver((list) => handler(list.getEntries()));
    po.observe(init);
    raw.observers.push({ po, handler });
  };
  raw.flush = () => raw.observers.forEach(({ po, handler }) => handler(po.takeRecords()));
  try {
    observe((entries) => {
      for (const e of entries) raw.lcp.push({ time: e.startTime, size: e.size, el: describe(e.element), url: e.url || '' });
    }, { type: 'largest-contentful-paint', buffered: true });
    observe((entries) => {
      for (const e of entries) {
        raw.shifts.push({
          value: e.value, time: e.startTime, hadRecentInput: e.hadRecentInput,
          sources: (e.sources || []).map((s) => describe(s.node)).filter(Boolean),
        });
      }
    }, { type: 'layout-shift', buffered: true });
    const onEvents = (entries) => {
      for (const e of entries) {
        if (e.interactionId) raw.events.push({ id: e.interactionId, duration: e.duration, name: e.name, target: describe(e.target) });
      }
    };
    observe(onEvents, { type: 'event', buffered: true, durationThreshold: 16 });
    observe(onEvents, { type: 'first-input', buffered: true });
  } catch (err) {
    raw.error = String(err);
  }
}

function registerWebVitalsScript() {
  window.__wv = { LCP: null, CLS: null, INP: null };
  const keep = (m) => {
    const a = m.attribution || {};
    window.__wv[m.name] = {
      value: m.value,
      target: a.target || a.largestShiftTarget || a.interactionTarget || null,
      detail: m.name === 'INP' ? a.interactionType || null : m.name === 'LCP' ? a.url || null : null,
      breakdown:
        m.name === 'INP'
          ? { 'input delay': a.inputDelay, processing: a.processingDuration, 'presentation delay': a.presentationDelay }
          : m.name === 'LCP'
            ? { TTFB: a.timeToFirstByte, 'resource load delay': a.resourceLoadDelay, 'resource load': a.resourceLoadDuration, 'render delay': a.elementRenderDelay }
            : null,
    };
  };
  const opts = { reportAllChanges: true };
  webVitals.onLCP(keep, opts);
  webVitals.onCLS(keep, opts);
  webVitals.onINP(keep, { ...opts, durationThreshold: 16 });
}

/**
 * Finalises both measurements in one synchronous task (runs inside the page):
 *  - simulates the tab becoming hidden, which makes web-vitals drain its observers
 *    (takeRecords) and report final values — exactly what happens when a real user
 *    leaves the page;
 *  - drains the raw observers the same way, so both see the identical entry set.
 * Returns { wv, raw } where raw holds LCP / CLS / INP computed from raw entries.
 */
function finaliseMetrics() {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  const raw = window.__raw;
  raw.flush();
  // LCP: the latest candidate is the final LCP.
  const lastLcp = raw.lcp[raw.lcp.length - 1] || null;

  // CLS: largest "session window" (shifts < 1 s apart, window ≤ 5 s), ignoring
  // shifts within 500 ms of user input — same definition as web.dev/cls.
  let cls = 0, session = 0, first = 0, prev = 0, worst = null, sessionTop = null;
  for (const s of raw.shifts) {
    if (s.hadRecentInput) continue;
    if (session && s.time - prev < 1000 && s.time - first < 5000) {
      session += s.value;
    } else {
      session = s.value;
      first = s.time;
      sessionTop = null;
    }
    if (!sessionTop || s.value > sessionTop.value) sessionTop = s;
    prev = s.time;
    if (session > cls) {
      cls = session;
      worst = sessionTop;
    }
  }

  // INP: per interaction take the longest event; then p98 (worst one for < 50 interactions).
  const byId = new Map();
  for (const e of raw.events) {
    const cur = byId.get(e.id);
    if (!cur || e.duration > cur.duration) byId.set(e.id, e);
  }
  const sorted = [...byId.values()].sort((a, b) => b.duration - a.duration);
  const count = performance.interactionCount || byId.size;
  const inpEntry = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(count / 50))] : null;

  const rawResult = {
    LCP: lastLcp ? { value: lastLcp.time, target: lastLcp.el, detail: lastLcp.url || null } : null,
    CLS: { value: cls, target: worst ? worst.sources[0] || null : null },
    INP: inpEntry ? { value: inpEntry.duration, target: inpEntry.target, detail: inpEntry.name } : null,
    interactions: byId.size,
    viewport: { innerWidth: window.innerWidth, clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth },
    error: raw.error || null,
  };
  return { wv: JSON.parse(JSON.stringify(window.__wv)), raw: rawResult };
}

/** Marks visible, safe-to-click interactive elements; returns how many were tagged. */
function tagInteractiveElements(max) {
  const selector = [
    'button:not([disabled])', '[role="button"]', 'summary', 'a[href^="#"]', '[tabindex="0"]',
    'input[type="checkbox"]', 'input[type="radio"]', 'label[for]',
  ].join(',');
  const seen = new Set();
  let n = 0;
  for (const el of document.querySelectorAll(selector)) {
    if (n >= max) break;
    if (el.closest('form') && el.matches('button:not([type="button"])')) continue; // avoid submits
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    if (r.width < 4 || r.height < 4 || st.visibility === 'hidden' || st.display === 'none' || st.pointerEvents === 'none') continue;
    const key = el.outerHTML.slice(0, 200);
    if (seen.has(key)) continue;
    seen.add(key);
    el.setAttribute('data-wv-target', String(n++));
  }
  return n;
}

// ───────────────────────────── Measurement ─────────────────────────────

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const debug = process.env.WV_DEBUG ? (...a) => console.error('[debug]', ...a) : () => {};

/**
 * Optional (--gpu) renderer flags. Default headless Chromium uses SwiftShader (software),
 * which is reproducible on any machine. ANGLE/Vulkan uses a real driver when one is
 * exposed (or Mesa llvmpipe). Unsupported flags are ignored and Chromium falls back to
 * SwiftShader — the "Renderer" header line always shows which one was actually used.
 */
const GPU_ARGS = ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'];

/** Median requestAnimationFrame interval while idle (runs inside the page). */
function idleFrameInterval() {
  return new Promise((resolve) => {
    const ts = [];
    const deadline = performance.now() + 2000;
    const tick = (t) => {
      ts.push(t);
      if (ts.length < 31 && t < deadline) return requestAnimationFrame(tick);
      const d = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b);
      resolve(d.length ? d[Math.floor(d.length / 2)] : null);
    };
    requestAnimationFrame(tick);
  });
}

function rendererName() {
  const gl = document.createElement('canvas').getContext('webgl');
  if (!gl) return 'no WebGL';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
}
const idle = (page) => page.evaluate(() => new Promise((r) => requestIdleCallback(() => r(), { timeout: 1000 })));

async function measureOnce(browser, url, bp, opts, scripts) {
  const context = await browser.newContext({
    viewport: { width: bp.width, height: bp.height },
    deviceScaleFactor: bp.dpr,
    isMobile: bp.mobile,
    hasTouch: bp.mobile,
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(e.message));

  try {
    if (opts.throttle) {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8,
      });
    }
    await page.addInitScript(instrumentationScript);
    await page.addInitScript({ content: `${scripts.webVitals}\n;(${registerWebVitalsScript})();` });

    let t0 = Date.now();
    const response = await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
    if (!response || !response.ok()) throw new Error(`HTTP ${response ? response.status() : 'no response'} for ${url}`);
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
    await wait(1000); // let late LCP candidates / shifts land
    await idle(page);

    // Phase 1 — rendering speed. LCP keeps being observed until the first real user input
    // (phase 3); the browser and web-vitals both freeze it there, per the LCP spec.
    const frameMs = await page.evaluate(idleFrameInterval);
    debug(bp.width, 'load+settle', Date.now() - t0, 'ms; frame', frameMs);
    t0 = Date.now();

    // Phase 2 — scroll the full page like a reader would (catches scroll-triggered shifts).
    await page.evaluate(async () => {
      const step = Math.max(200, Math.floor(window.innerHeight * 0.8));
      for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 120));
      }
      window.scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 300));
    });

    debug(bp.width, 'scroll', Date.now() - t0, 'ms');
    t0 = Date.now();

    // Phase 3 — real (trusted) interactions for INP.
    const count = await page.evaluate(tagInteractiveElements, MAX_INTERACTIONS);
    const startUrl = page.url().split('#')[0];
    let performed = 0;
    for (let i = 0; i < count; i++) {
      const el = page.locator(`[data-wv-target="${i}"]`);
      try {
        if (bp.mobile) await el.tap({ timeout: 1500 });
        else await el.click({ timeout: 1500 });
        performed++;
      } catch {
        // element covered / detached / never stable — skip it
      }
      await wait(300);
      // If the interaction opened a dialog/overlay, close it like a user would (Escape is
      // itself a measured interaction) and let its close animation finish so it can't
      // cover — and block — the next target.
      const overlayOpen = await page
        .evaluate(() => !!document.querySelector('dialog[open], [aria-modal="true"]:not([hidden])'))
        .catch(() => false);
      if (overlayOpen) {
        await page.keyboard.press('Escape').catch(() => {});
        await wait(800);
      }
      if (page.url().split('#')[0] !== startUrl) {
        await page.goBack({ waitUntil: 'load' }).catch(() => {});
        break;
      }
    }
    await page.keyboard.press('Tab'); // one keyboard interaction too
    performed++;
    await wait(800);
    await idle(page);

    debug(bp.width, 'interactions', Date.now() - t0, 'ms; performed', performed, 'of', count + 1);
    const { wv, raw } = await page.evaluate(finaliseMetrics);
    return { wv, raw, performed, frameMs, consoleErrors };
  } finally {
    await context.close();
  }
}

/** Cross-checks one run; returns a list of verification problems (empty = verified). */
function verifyRun(run, bp) {
  const problems = [];
  const { wv, raw } = run;
  if (raw.error) problems.push(`raw observer error: ${raw.error}`);
  for (const m of ['LCP', 'CLS', 'INP']) {
    const a = wv[m]?.value ?? null;
    const b = raw[m]?.value ?? null;
    if (m !== 'INP' && a == null) problems.push(`web-vitals did not report ${m}`);
    if ((a == null) !== (b == null)) problems.push(`${m}: web-vitals=${a} vs raw=${b}`);
    else if (a != null && Math.abs(a - b) > TOLERANCE[m]) problems.push(`${m} mismatch: web-vitals=${fmt[m](a)} vs raw=${fmt[m](b)}`);
  }
  if (wv.LCP && !(wv.LCP.value > 0)) problems.push('LCP is not a positive time');
  if (raw.interactions === 0) problems.push('no interaction was registered by the browser (INP unmeasurable)');
  if (raw.viewport.clientWidth !== bp.width) {
    problems.push(`viewport is ${raw.viewport.clientWidth}px, expected ${bp.width}px`);
  }
  return problems;
}

const median = (xs) => {
  const v = xs.filter((x) => x != null).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};

/** Picks the run whose value is the median, to keep target/attribution consistent. */
function medianRun(runs, metric) {
  const withValue = runs.filter((r) => r.wv[metric]?.value != null);
  if (!withValue.length) return null;
  const sorted = [...withValue].sort((a, b) => a.wv[metric].value - b.wv[metric].value);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

// ───────────────────────────── Main ─────────────────────────────

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) return printHelp();
  if (!opts.pages.length) usageError('Give at least one page file, e.g. `node scripts/web-vitals-check.mjs index.html`');

  // Validate the pages up front.
  const pages = opts.pages.map((p) => {
    if (/^https?:\/\//i.test(p)) return { name: p, url: p };
    const abs = path.resolve(opts.root, p);
    if (!/\.html?$/i.test(abs)) usageError(`"${p}" is not an .html/.htm file`);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) usageError(`File not found: ${abs}`);
    if (!abs.startsWith(opts.root + path.sep)) usageError(`"${p}" is outside the web root ${opts.root} (use --root)`);
    return { name: p, rel: path.relative(opts.root, abs).split(path.sep).map(encodeURIComponent).join('/') };
  });

  let breakpoints = BREAKPOINTS;
  if (opts.only) breakpoints = breakpoints.filter((b) => opts.only.includes(b.group));
  if (opts.widths) breakpoints = breakpoints.filter((b) => opts.widths.includes(b.width));
  if (!breakpoints.length) usageError('No breakpoints match the --only/--widths filters');

  // The package only exports its module entries, so locate the IIFE build next to them.
  const wvDist = path.dirname(require.resolve('web-vitals/attribution'));
  const scripts = { webVitals: fs.readFileSync(path.join(wvDist, 'web-vitals.attribution.iife.js'), 'utf8') };
  const { server, port, missing } = await startServer(opts.root);
  const browser = await chromium.launch({ headless: true, args: opts.gpu ? GPU_ARGS : [] });
  const renderer = await (async () => {
    const p = await browser.newPage();
    try {
      return await p.evaluate(rendererName);
    } finally {
      await p.close();
    }
  })();
  const wvVersion = JSON.parse(fs.readFileSync(path.join(wvDist, '..', 'package.json'), 'utf8')).version;

  console.log(c.bold('\nCore Web Vitals evaluator'));
  console.log(c.dim(`Engine: headless Chromium ${browser.version()} · web-vitals ${wvVersion} · ${opts.runs} run(s) per breakpoint (median)`));
  console.log(c.dim(`Network/CPU: ${opts.throttle ? 'throttled (Slow 4G, 4x CPU)' : 'unthrottled (local machine)'} · served from http://127.0.0.1:${port}`));
  console.log(c.dim(`Renderer: ${renderer}`));
  console.log(c.dim(`Budgets: LCP ≤ ${BUDGETS.LCP / 1000} s · CLS ≤ ${BUDGETS.CLS} · INP ≤ ${BUDGETS.INP} ms`));

  const report = [];
  let allGood = true;
  try {
    for (const pg of pages) {
      const url = pg.url || `http://127.0.0.1:${port}/${pg.rel}`;
      console.log(`\n${c.cyan('▶')} ${c.bold(pg.name)}  ${c.dim(url)}`);
      const rows = [];
      const notes = [];
      for (const bp of breakpoints) {
        const tag = `${bp.label} ${bp.width}px`;
        const runs = [];
        const problems = [];
        for (let r = 0; r < opts.runs; r++) {
          if (process.stdout.isTTY) process.stdout.write(c.dim(`  measuring ${tag} (run ${r + 1}/${opts.runs})…`.padEnd(60)) + '\r');
          try {
            const run = await measureOnce(browser, url, bp, opts, scripts);
            runs.push(run);
            for (const p of verifyRun(run, bp)) problems.push(`run ${r + 1}: ${p}`);
          } catch (err) {
            problems.push(`run ${r + 1}: ${err.message.split('\n')[0]}`);
          }
        }
        if (process.stdout.isTTY) process.stdout.write(' '.repeat(60) + '\r');

        const result = { breakpoint: bp, runs: runs.length, problems, metrics: {} };
        for (const m of ['LCP', 'CLS', 'INP']) {
          const values = runs.map((r) => r.wv[m]?.value ?? null);
          const mr = medianRun(runs, m);
          result.metrics[m] = {
            value: median(values), all: values, pass: passes(m, median(values)),
            target: mr?.wv[m]?.target ?? null, detail: mr?.wv[m]?.detail ?? null, breakdown: mr?.wv[m]?.breakdown ?? null,
          };
        }
        result.frameMs = median(runs.map((r) => r.frameMs));
        const pageErrors = [...new Set(runs.flatMap((r) => r.consoleErrors))];
        if (pageErrors.length) notes.push(`${tag}: JS error(s) on page: ${pageErrors.slice(0, 3).join(' | ')}`);

        const verified = runs.length === opts.runs && problems.length === 0;
        const ok = ['LCP', 'CLS', 'INP'].every((m) => result.metrics[m].pass);
        result.verified = verified;
        result.pass = ok;
        allGood &&= ok && verified;
        report.push({ page: pg.name, url, ...result, pageErrors });

        rows.push([
          bp.label, `${bp.width}×${bp.height}`,
          colorMetric('LCP', result.metrics.LCP.value), colorMetric('CLS', result.metrics.CLS.value), colorMetric('INP', result.metrics.INP.value),
          result.frameMs == null ? 'n/a' : result.frameMs > SLOW_FRAME_MS ? c.yellow(`${Math.round(result.frameMs)} ms`) : `${Math.round(result.frameMs)} ms`,
          ok ? c.green('PASS') : c.red('FAIL'), verified ? c.green('✔ yes') : c.yellow('✘ no'),
        ]);
        if (result.frameMs > SLOW_FRAME_MS) {
          notes.push(`${tag}: idle frame interval ${Math.round(result.frameMs)} ms (< ${Math.round(1000 / result.frameMs)} fps) — the page or this machine renders slowly, which adds directly to INP`);
        }
        for (const m of ['LCP', 'CLS', 'INP']) {
          const mm = result.metrics[m];
          if (mm.value != null && !mm.pass) {
            const where = [mm.target && `element: ${mm.target}`, mm.detail && (m === 'INP' ? `type: ${mm.detail}` : `resource: ${mm.detail}`)].filter(Boolean).join(', ');
            notes.push(`${tag}: ${m} ${fmt[m](mm.value)} over budget${where ? ` (${where})` : ''}`);
            if (mm.breakdown) {
              const parts = Object.entries(mm.breakdown).filter(([, v]) => typeof v === 'number').map(([k, v]) => `${k} ${Math.round(v)} ms`);
              if (parts.length) notes.push(`    ↳ breakdown: ${parts.join(' · ')}`);
            }
          }
        }
        for (const p of problems) notes.push(`${tag}: verification — ${p}`);
      }

      console.log(table(['Breakpoint', 'Viewport', 'LCP', 'CLS', 'INP', 'Frame', 'Result', 'Verified'], rows));
      if (notes.length) {
        console.log(c.bold('  Details:'));
        for (const n of notes) console.log(n.startsWith('    ') ? `  ${n}` : `  • ${n}`);
      }
    }
  } finally {
    await browser.close();
    server.close();
  }

  if (missing.size) console.log(c.yellow(`\n⚠ 404 (missing local files): ${[...missing].join(', ')}`));

  const total = report.length;
  const passed = report.filter((r) => r.pass).length;
  const verified = report.filter((r) => r.verified).length;
  console.log(
    `\n${c.bold('Summary:')} ${passed === total ? c.green(`${passed}/${total} passed`) : c.red(`${passed}/${total} passed`)} · ` +
      `${verified === total ? c.green(`${verified}/${total} verified`) : c.yellow(`${verified}/${total} verified`)} · ` +
      `overall ${allGood ? c.green('PASS') : c.red('FAIL')}\n`,
  );

  if (opts.json) {
    fs.writeFileSync(opts.json, JSON.stringify({ budgets: BUDGETS, throttle: opts.throttle, runs: opts.runs, results: report }, null, 2));
    console.log(c.dim(`Full results written to ${opts.json}\n`));
  }
  process.exitCode = allGood ? 0 : 1;
}

main().catch((err) => {
  console.error(c.red(`\nFatal: ${err.stack || err}`));
  process.exit(2);
});
