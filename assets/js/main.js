/* =========================================================
   huntermobly.cloud — main script
   - Renders GitHub security repos / repos / capabilities from data.js
   - Skeleton loaders + lazy (on-scroll) loading of GitHub repos
   - GSAP + ScrollTrigger animations, 3D cube, tilt cards
   - Works (without animation) if GSAP fails to load
   ========================================================= */
(function () {
  "use strict";

  const DATA = window.SITE_DATA || { securityRepos: [], capabilities: [], fallbackRepos: [], githubUser: "", reposPerPage: 6 };
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const hasGSAP = typeof window.gsap !== "undefined";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  if (hasGSAP && window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

  /* Escape untrusted text (GitHub API data) before inserting as HTML */
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^https:\/\/github\.com\//i.test(u || "") ? u : "#");

  /* ---------- Inline SVG icon set (no image requests) ---------- */
  const ICONS = {
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    network: '<rect x="9" y="2" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/><path d="M12 8v4M5 16v-2h14v2"/>',
    cloud: '<path d="M17.5 19a4.5 4.5 0 1 0-1.4-8.78A6 6 0 0 0 4.5 12.5 3.5 3.5 0 0 0 6 19h11.5z"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M14 9l2 2"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    radar: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6-6"/>',
    terminal: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m6 9 3 3-3 3M12 15h6"/>',
    code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
    star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
    fork: '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="5" r="2"/><circle cx="12" cy="19" r="2"/><path d="M6 7v2a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V7M12 12v5"/>',
    repo: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>'
  };
  const icon = (name, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.shield}</svg>`;

  const LANG_COLORS = { Python: "#3572A5", Go: "#00ADD8", Rust: "#dea584", JavaScript: "#f1e05a", TypeScript: "#3178c6", Shell: "#89e051", HTML: "#e34c26", CSS: "#563d7c", C: "#555555", "C++": "#f34b7d", Java: "#b07219", PowerShell: "#012456", YARA: "#22f5a5", Ruby: "#701516", PHP: "#4F5D95" };

  /* ---------- Skeleton card ---------- */
  const skeletonCard = () => `
    <div class="card skeleton" aria-hidden="true">
      <div class="flex items-center gap-3"><div class="sk w-12 h-12 rounded-xl"></div><div class="flex-1 space-y-2"><div class="sk h-4 w-2/3"></div><div class="sk h-3 w-1/3"></div></div></div>
      <div class="mt-5 space-y-2"><div class="sk h-3 w-full"></div><div class="sk h-3 w-5/6"></div><div class="sk h-3 w-4/6"></div></div>
      <div class="mt-6 flex gap-2"><div class="sk h-5 w-16"></div><div class="sk h-5 w-20"></div></div>
    </div>`;
  const showSkeletons = (el, n) => { el.innerHTML = Array.from({ length: n }, skeletonCard).join(""); };

  /* =========================================================
     GITHUB SECURITY REPOS (static list from data.js)
     One block per repository; the whole block is a single link
     that opens the repository on GitHub in a new tab.
     Styling is Tailwind utilities only; motion is gsap.matchMedia().
     ========================================================= */
  const SECURITY_REPOS = (DATA.securityRepos || []).flatMap((g) =>
    (g.repos || []).map(([name, slug]) => ({ name, slug, category: g.category, icon: g.icon, url: `https://github.com/${slug}` })));

  const securityRepoCard = (r) => `
    <a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer" data-sec-card
       aria-label="Open ${esc(r.name)} on GitHub (opens in a new tab)"
       class="group flex min-w-0 flex-col gap-3 rounded-2xl border border-white/10 bg-gradient-to-br from-ink-800/80 to-ink-950/90 p-4 transition-[border-color,box-shadow] duration-300 [transform-style:preserve-3d] hover:border-neon-green/40 hover:shadow-[0_30px_60px_-30px_rgba(34,245,165,0.35)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-neon-green sm:gap-4 sm:p-5 3xl:p-6">
      <span class="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-neon-green/25 bg-neon-green/10 text-neon-green sm:h-12 sm:w-12">${icon(r.icon, "h-5 w-5 sm:h-6 sm:w-6")}</span>
      <span class="block min-w-0">
        <span class="block truncate font-mono text-[10px] uppercase tracking-widest text-slate-500 sm:text-[11px]">${esc(r.category)}</span>
        <span role="heading" aria-level="3" class="mt-1 block break-words text-base font-semibold leading-snug text-white sm:text-lg xl:text-xl">${esc(r.name)}</span>
        <span class="mt-1 block truncate font-mono text-[11px] text-slate-400 sm:text-xs">${esc(r.slug)}</span>
      </span>
      <span class="mt-auto inline-flex items-center gap-1 border-t border-white/5 pt-3 text-xs font-medium text-neon-green transition-all group-hover:gap-2 sm:pt-4 sm:text-sm">View on GitHub <span aria-hidden="true">↗</span></span>
    </a>`;

  const SECURITY_CHIP = "min-h-[38px] whitespace-nowrap rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-[13px] text-slate-400 transition-colors hover:border-white/25 hover:text-white aria-selected:border-neon-green aria-selected:bg-neon-green aria-selected:font-semibold aria-selected:text-ink-950 aria-selected:hover:text-ink-950";

  /* Responsive motion: reveal distance/stagger scale with the breakpoint,
     3D tilt is desktop + fine-pointer only, reduced-motion gets none. */
  const revealedSecurityCards = new WeakSet();
  let securityMM = null;
  function animateSecurityRepos(grid) {
    if (!hasGSAP) return;
    if (securityMM) securityMM.revert();
    securityMM = gsap.matchMedia();
    securityMM.add({
      phone: "(max-width: 599.98px)",
      desktop: "(min-width: 1024px)",
      hover: "(hover: hover) and (pointer: fine)",
      reduce: "(prefers-reduced-motion: reduce)"
    }, (ctx) => {
      const { phone, desktop, hover, reduce } = ctx.conditions;
      if (reduce) return;

      const pending = $$("[data-sec-card]", grid).filter((c) => !revealedSecurityCards.has(c));
      if (pending.length) {
        const from = phone ? { opacity: 0, y: 20 }
          : desktop ? { opacity: 0, y: 40, rotateX: -12, transformPerspective: 900 }
          : { opacity: 0, y: 30 };
        const show = (batch) => {
          batch.forEach((c) => revealedSecurityCards.add(c));
          gsap.to(batch, { opacity: 1, y: 0, rotateX: 0, duration: phone ? 0.45 : 0.7, ease: "power3.out", stagger: phone ? 0.04 : 0.06, overwrite: true });
        };
        gsap.set(pending, from);
        if (window.ScrollTrigger) ScrollTrigger.batch(pending, { start: "top 92%", once: true, onEnter: show });
        else show(pending);
      }

      if (!(desktop && hover)) return;
      const tilt = (card, rx, ry) => gsap.to(card, { rotateX: rx, rotateY: ry, transformPerspective: 900, duration: 0.5, ease: "power2.out", overwrite: "auto" });
      const onMove = (e) => {
        const card = e.target.closest("[data-sec-card]");
        if (!card || !revealedSecurityCards.has(card)) return;
        const r = card.getBoundingClientRect();
        tilt(card, (0.5 - (e.clientY - r.top) / r.height) * 12, ((e.clientX - r.left) / r.width - 0.5) * 12);
      };
      const onOut = (e) => {
        const card = e.target.closest("[data-sec-card]");
        if (card && !card.contains(e.relatedTarget)) tilt(card, 0, 0);
      };
      grid.addEventListener("pointermove", onMove);
      grid.addEventListener("pointerout", onOut);
      return () => {
        grid.removeEventListener("pointermove", onMove);
        grid.removeEventListener("pointerout", onOut);
      };
    });
  }

  function initSecurityRepos() {
    const grid = $("#securityRepoGrid");
    const filters = $("#securityRepoFilters");
    if (!grid || !filters) return;

    const cats = ["All", ...(DATA.securityRepos || []).map((g) => g.category)];
    filters.innerHTML = cats.map((c, i) => `<button type="button" class="${SECURITY_CHIP}" role="tab" aria-selected="${i === 0}" data-filter="${esc(c)}">${esc(c)}</button>`).join("");

    const render = (cat) => {
      const list = cat === "All" ? SECURITY_REPOS : SECURITY_REPOS.filter((r) => r.category === cat);
      grid.innerHTML = list.map(securityRepoCard).join("");
      animateSecurityRepos(grid);
    };

    filters.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-filter]");
      if (!btn) return;
      $$("[data-filter]", filters).forEach((b) => b.setAttribute("aria-selected", String(b === btn)));
      const cat = btn.dataset.filter;
      if (hasGSAP && !reduceMotion && grid.children.length) {
        gsap.to(grid.children, { opacity: 0, y: 12, duration: 0.18, overwrite: true, onComplete: () => render(cat) });
      } else render(cat);
    });

    render("All");
  }

  /* =========================================================
     GITHUB REPOS (lazy fetch + cache + fallback)
     ========================================================= */
  const CACHE_KEY = `gh-repos:${DATA.githubUser}`;
  const CACHE_TTL = 60 * 60 * 1000; // 1h — GitHub allows 60 unauthenticated req/hour per IP

  async function fetchRepos() {
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (_) { /* storage unavailable */ }
    if (cached && Date.now() - cached.t < CACHE_TTL) return { repos: cached.repos, live: true };

    if (!DATA.githubUser) throw new Error("No GitHub user configured");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const res = await fetch(`https://api.github.com/users/${encodeURIComponent(DATA.githubUser)}/repos?per_page=100&sort=updated`, {
        headers: { Accept: "application/vnd.github+json" }, signal: ctrl.signal
      });
      if (!res.ok) {
        // Rate-limited / error: prefer stale cached data over sample data
        if (cached && cached.repos && cached.repos.length) return { repos: cached.repos, live: true };
        throw new Error(`GitHub API ${res.status}`);
      }
      const json = await res.json();
      const repos = json
        .filter((r) => !r.fork && !r.archived)
        .map((r) => ({ name: r.name, description: r.description, language: r.language, stars: r.stargazers_count, forks: r.forks_count, topics: r.topics || [], url: r.html_url, updated: r.pushed_at }))
        .sort((a, b) => b.stars - a.stars || new Date(b.updated) - new Date(a.updated));
      if (!repos.length) throw new Error("No public repos");
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), repos })); } catch (_) {}
      return { repos, live: true };
    } finally { clearTimeout(timer); }
  }

  const repoCard = (r) => {
    const color = LANG_COLORS[r.language] || "#94a3b8";
    return `
    <article class="card tilt">
      <div class="flex items-center gap-3 lift">
        <div class="icon-tile shrink-0">${icon("repo")}</div>
        <div class="min-w-0">
          <h3 class="truncate font-mono text-base font-semibold text-white">${esc(r.name)}</h3>
          <p class="text-xs text-slate-500">${esc(DATA.githubUser)}</p>
        </div>
      </div>
      <p class="mt-4 text-sm leading-relaxed text-slate-400 line-clamp-3 lift-sm">${esc(r.description || "No description provided.")}</p>
      ${r.topics && r.topics.length ? `<div class="mt-4 flex flex-wrap gap-1.5 lift-sm">${r.topics.slice(0, 4).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
      <div class="grow min-h-5"></div>
      <div class="pt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-white/5 text-xs text-slate-400 lift-sm">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
          ${r.language ? `<span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-full" style="background:${esc(color)}"></span>${esc(r.language)}</span>` : ""}
          <span class="flex items-center gap-1" title="Stars">${icon("star", "w-3.5 h-3.5")}${Number(r.stars) || 0}</span>
          <span class="flex items-center gap-1" title="Forks">${icon("fork", "w-3.5 h-3.5")}${Number(r.forks) || 0}</span>
        </div>
        <a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer" class="font-medium text-neon-green hover:underline" aria-label="Open ${esc(r.name)} on GitHub">Repo ↗</a>
      </div>
    </article>`;
  };

  function initRepos() {
    const grid = $("#repoGrid");
    const status = $("#repoStatus");
    const more = $("#loadMore");
    const search = $("#repoSearch");
    if (!grid) return;

    const profile = `https://github.com/${encodeURIComponent(DATA.githubUser)}`;
    ["#githubProfile", "#githubCta"].forEach((s) => { const a = $(s); if (a) a.href = profile; });

    let all = [], shown = 0, query = "";
    const perPage = DATA.reposPerPage || 6;

    const filtered = () => !query ? all : all.filter((r) =>
      [r.name, r.description, r.language, ...(r.topics || [])].join(" ").toLowerCase().includes(query));

    const paint = (reset) => {
      const list = filtered();
      if (reset) { grid.innerHTML = ""; shown = 0; }
      const next = list.slice(shown, shown + perPage);
      grid.insertAdjacentHTML("beforeend", next.map(repoCard).join(""));
      const added = Array.from(grid.children).slice(shown);
      shown += next.length;
      if (!list.length) grid.innerHTML = `<p class="col-span-full text-center text-slate-500 py-10">No projects match “${esc(query)}”.</p>`;
      more.classList.toggle("hidden", shown >= list.length);
      enhanceCards(grid, added);
    };

    more.addEventListener("click", () => paint(false));
    let t;
    search.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => { query = search.value.trim().toLowerCase(); if (all.length) paint(true); }, 180);
    });

    showSkeletons(grid, perPage);
    status.textContent = "> fetching repositories…";

    // Only hit the GitHub API once the section is about to be seen
    onNearViewport(grid, async () => {
      let live = false;
      try {
        const res = await fetchRepos();
        all = res.repos; live = res.live;
      } catch (err) {
        all = DATA.fallbackRepos.map((r) => ({ ...r, url: profile }));
        console.info("[repos] using fallback:", err.message);
      }
      status.textContent = live
        ? `> ${all.length} public repositories loaded live from github.com/${DATA.githubUser}`
        : "> GitHub unavailable — showing sample projects";
      const repoCounter = $("#repoCounter");
      if (live && repoCounter) animateCounter(repoCounter, all.length);
      paint(true);
    });
  }

  /* =========================================================
     CAPABILITIES
     ========================================================= */
  function initCapabilities() {
    const grid = $("#capGrid");
    if (!grid) return;
    grid.innerHTML = DATA.capabilities.map((c) => `
      <div class="card tilt text-center items-center">
        <div class="icon-tile lift">${icon(c.icon)}</div>
        <h3 class="mt-4 font-semibold text-white lift-sm">${esc(c.title)}</h3>
        <p class="mt-1 text-sm text-slate-400 lift-sm">${esc(c.text)}</p>
      </div>`).join("");
    enhanceCards(grid);
  }

  /* =========================================================
     Helpers: lazy trigger, tilt, reveal
     ========================================================= */
  function onNearViewport(el, cb) {
    if (!("IntersectionObserver" in window)) return cb();
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); cb(); }
    }, { rootMargin: "300px 0px" });
    io.observe(el);
  }

  function attachTilt(card) {
    if (!canHover || reduceMotion || card.dataset.tilt) return;
    card.dataset.tilt = "1";
    const max = 8;
    const set = hasGSAP
      ? (rx, ry) => gsap.to(card, { rotateX: rx, rotateY: ry, transformPerspective: 900, duration: 0.5, ease: "power2.out" })
      : (rx, ry) => { card.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg)`; };
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      card.style.setProperty("--mx", `${px * 100}%`);
      card.style.setProperty("--my", `${py * 100}%`);
      set((0.5 - py) * max * 2, (px - 0.5) * max * 2);
    });
    card.addEventListener("pointerleave", () => set(0, 0));
  }

  function enhanceCards(container, list) {
    const cards = (list || Array.from(container.children)).filter((c) => c.classList && c.classList.contains("tilt"));
    cards.forEach(attachTilt);
    if (!hasGSAP || reduceMotion || !cards.length) return;
    // Already on screen (filter/search/load-more) -> animate now; otherwise reveal on scroll
    const inView = container.getBoundingClientRect().top < window.innerHeight * 0.85;
    gsap.fromTo(cards,
      { opacity: 0, y: 40, rotateX: -12, transformPerspective: 900 },
      { opacity: 1, y: 0, rotateX: 0, duration: 0.7, ease: "power3.out", stagger: 0.07, clearProps: "opacity,y",
        scrollTrigger: !inView && window.ScrollTrigger ? { trigger: container, start: "top 85%", once: true } : undefined });
  }

  /* =========================================================
     Nav, mobile menu, counters, hero animation
     ========================================================= */
  function initNav() {
    const nav = $("#nav");
    const btn = $("#menuBtn");
    const menu = $("#mobileMenu");
    const iconPath = $("#menuIcon");
    const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 20);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const setOpen = (open) => {
      menu.classList.toggle("hidden", !open);
      btn.setAttribute("aria-expanded", String(open));
      btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      iconPath.setAttribute("d", open ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16");
      if (open && hasGSAP && !reduceMotion) gsap.from($$(".mobile-link", menu), { x: -16, opacity: 0, stagger: 0.05, duration: 0.3 });
    };
    btn.addEventListener("click", () => setOpen(menu.classList.contains("hidden")));
    $$(".mobile-link", menu).forEach((a) => a.addEventListener("click", () => setOpen(false)));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });
    window.matchMedia("(min-width: 768px)").addEventListener("change", (e) => e.matches && setOpen(false));

    // Active link highlight
    const links = $$(".nav-link");
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) links.forEach((l) => l.classList.toggle("active", l.getAttribute("href") === `#${en.target.id}`));
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    ["products", "projects", "stack", "contact"].forEach((id) => { const s = document.getElementById(id); if (s) io.observe(s); });
  }

  function animateCounter(el, target, delay = 0) {
    const dec = parseInt(el.dataset.decimals || "0", 10);
    el.dataset.target = String(target);
    if (!hasGSAP || reduceMotion) { el.textContent = Number(target).toFixed(dec); return; }
    if (el._c) gsap.killTweensOf(el._c);
    const o = (el._c = { v: parseFloat(el.textContent) || 0 });
    gsap.to(o, { v: target, duration: 1.8, ease: "power2.out", delay, onUpdate: () => { el.textContent = o.v.toFixed(dec); } });
  }

  function runCounters() {
    $$(".counter").forEach((el) => animateCounter(el, parseFloat(el.dataset.target) || 0, 0.4));
  }

  function initHero() {
    const scene = $("#scene");
    const wrap = $("#tiltWrap");
    const secCounter = $("#securityRepoCounter");
    if (secCounter) secCounter.dataset.target = String(SECURITY_REPOS.length);

    // Cube orientation (spin, drag/swipe, inertia, tap → Geometry Lab) lives in hero-cube.js.
    // It writes matrix3d() to #cube directly, so GSAP must not tween #cube's transform here.
    if (window.HeroCube) window.HeroCube.init();

    if (!hasGSAP || reduceMotion) { runCounters(); return; }

    const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
    tl.from(".hero-anim", { y: 30, opacity: 0, duration: 0.9, stagger: 0.12 })
      .from(scene, { scale: 0.6, opacity: 0, rotateY: -60, duration: 1.2 }, "-=0.8");
    runCounters();

    // Gentle float on the wrapper (composes with the parallax rotateX/Y below)
    gsap.to(wrap, { y: -14, duration: 2.4, ease: "sine.inOut", yoyo: true, repeat: -1 });

    // Mouse parallax on the scene (desktop only)
    if (canHover) {
      const qx = gsap.quickTo(wrap, "rotateY", { duration: 0.8, ease: "power3.out" });
      const qy = gsap.quickTo(wrap, "rotateX", { duration: 0.8, ease: "power3.out" });
      window.addEventListener("pointermove", (e) => {
        qx((e.clientX / window.innerWidth - 0.5) * 24);
        qy(-(e.clientY / window.innerHeight - 0.5) * 18);
      }, { passive: true });
    }

    // Background orbs drift + scroll-linked hero fade
    gsap.to(".orb-a", { x: "8vw", y: "6vh", duration: 14, yoyo: true, repeat: -1, ease: "sine.inOut" });
    gsap.to(".orb-b", { x: "-6vw", y: "-8vh", duration: 16, yoyo: true, repeat: -1, ease: "sine.inOut" });
    if (window.ScrollTrigger) {
      gsap.to("#heroVisual", { yPercent: 25, opacity: 0.2, scale: 0.85, ease: "none",
        scrollTrigger: { trigger: "#top", start: "top top", end: "bottom top", scrub: true } });

      gsap.utils.toArray(".reveal").forEach((el) => {
        gsap.from(el, { y: 40, opacity: 0, duration: 0.9, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 85%", once: true } });
      });
    }
  }

  /* =========================================================
     Boot
     ========================================================= */
  function boot() {
    const y = $("#year"); if (y) y.textContent = new Date().getFullYear();
    initNav();
    initSecurityRepos();
    initRepos();
    initCapabilities();
    attachTilt($("#contact .tilt"));
    initHero();

    const loader = $("#loader");
    if (loader) { loader.style.opacity = "0"; setTimeout(() => loader.remove(), 500); }

    // Recalculate trigger positions after fonts/late content settle
    if (window.ScrollTrigger) window.addEventListener("load", () => ScrollTrigger.refresh());
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
