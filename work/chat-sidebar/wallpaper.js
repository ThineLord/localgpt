/* Procedural wallpapers. No image or font fetches. */
(() => {
  "use strict";
  const KEY = "qwen-studio-wallpaper";
  const PAUSE_KEY = "qwen-studio-wallpaper-paused";
  const STYLES = ["off", "graphite", "starry", "lilies"];
  const BUTTONS = [
    ["wallpaperOff", "off"],
    ["wallpaperGraphite", "graphite"],
    ["wallpaperStarry", "starry"],
    ["wallpaperLilies", "lilies"],
  ];
  if (!document.getElementById("wallpaperOff")) return;

  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let style = "off";
  let paused = false;
  let field = null;
  let ctx = null;
  let scene = null;
  let raf = 0;
  let last = 0;
  let elapsed = 0;
  let frames = 0;

  function tr(key) {
    return typeof t === "function" ? t(key) : key;
  }
  function hash(x, y) {
    let n = Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca6b);
    n = Math.imul(n ^ (n >>> 16), 0xc2b2ae35);
    return (n ^ (n >>> 16)) >>> 0;
  }
  function cellSize(width, height, compact) {
    // Keep the relief fine on a laptop, and bound the scene size on larger displays.
    return Math.max(compact ? 3 : 4, Math.ceil(Math.sqrt(width * height / 58000)));
  }
  function cubePattern(cell, strength) {
    // One diamond cap and two shaded faces, sampled at pixel centers.
    const tile = document.createElement("canvas");
    tile.width = tile.height = cell;
    const face = tile.getContext("2d");
    for (let y = 0; y < cell; y++) {
      for (let x = 0; x < cell; x++) {
        const u = (x + 0.5) / cell - 0.5;
        const v = (y + 0.5) / cell;
        const bevel = Math.abs(u) * 0.52;
        let light = 0.83;
        if (v >= bevel && v < 1 - bevel) {
          light = v < 0.52 - bevel ? 1.13 : u < 0 ? 0.99 : 0.87;
        }
        const shade = Math.round(128 * (1 + (light - 1) * strength));
        face.fillStyle = `rgb(${shade} ${shade} ${shade})`;
        face.fillRect(x, y, 1, 1);
      }
    }
    return ctx.createPattern(tile, "repeat");
  }
  function graphite(cols, rows, image) {
    // Move the crests of the terraces, leaving the fine grain in place.
    // Cache one full relief profile, including its narrow cast shadow.
    const relief = new Float32Array(512);
    const cycle = relief.length / (2 * Math.PI);
    for (let i = 0; i < relief.length; i++) {
      const phase = i / cycle;
      const crest = (1 + Math.cos(phase)) / 2;
      relief[i] = 48 * crest ** 5 - 52 * Math.max(0, Math.sin(phase)) ** 4;
    }
    const tone = new Float32Array(cols * rows);
    const ridge = new Float32Array(cols * rows);
    const sweep = new Float32Array(cols * rows);
    for (let i = 0; i < tone.length; i++) {
      const col = i % cols, row = Math.floor(i / cols);
      const u = (col + .5) / cols, v = (row + .5) / rows;
      const bend = v + .17 * Math.sin(4.2 * u + .7) - .23 * u;
      tone[i] = 129 + 48 * Math.cos(5 * bend) + hash(col, row) % 9 - 4;
      ridge[i] = cycle * (30 * bend + 1.4 * Math.sin(6.3 * u - 2 * v));
      sweep[i] = 10 * u + 6 * bend;
    }
    const data = image.data;
    return (grid, time) => {
      const t = time / 1400, rise = Math.min(time / 950, 1);
      for (let i = 0; i < tone.length; i++) {
        const lift = 72 * Math.sin(sweep[i] - t) + 32 * Math.sin(.6 * sweep[i] + .5 * t);
        const shade = relief[Math.round(ridge[i] + rise * lift) & 511];
        const j = i * 4;
        data[j] = data[j + 1] = data[j + 2] = tone[i] + shade;
        data[j + 3] = 255;
      }
      grid.putImageData(image, 0, 0);
    };
  }
  function mix(a, b, t) {
    const k = t < 0 ? 0 : t > 1 ? 1 : t;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }
  function clampRgb(channels) {
    return channels.map((n) => Math.max(0, Math.min(255, Math.round(n))));
  }
  function starry(u, v) {
    const navy = [8, 22, 72];
    const blue = [25, 62, 148];
    const cyan = [70, 140, 196];
    const cream = [236, 226, 186];
    const gold = [244, 196, 72];
    const yellow = [255, 230, 120];
    // Bend horizontal strokes around two vortices, then pick out broken
    // ridges of lighter pigment along the direction of the wind.
    let x = u, y = v;
    for (const [cx, cy, twist, radius] of [[0.56, 0.32, 6.6, 0.22], [0.31, 0.27, -4.8, 0.14]]) {
      const dx = (x - cx) * 1.6, dy = y - cy;
      const angle = twist * Math.exp(-(dx * dx + dy * dy) / (radius * radius));
      x = cx + (dx * Math.cos(angle) - dy * Math.sin(angle)) / 1.6;
      y = cy + dx * Math.sin(angle) + dy * Math.cos(angle);
    }
    const wind = y + 0.083 * Math.sin(8 * x) + 0.04 * Math.sin(17 * x + y);
    const stroke = (1 + Math.cos(117 * wind + 0.48 * Math.sin(49 * x))) / 2;
    // The horizontal coordinate is already twisted into both vortices.
    // Advancing the pigment along it follows the tangent of each stroke.
    let phase = 64 * x + 7 * Math.sin(70 * wind);
    const broken = (1 + Math.cos(phase)) / 2;
    let strength = stroke ** 2 * (31 + 25 * stroke ** 4);
    let color = mix(navy, blue, 0.5 + 0.5 * Math.cos(37 * wind));
    color = mix(color, cyan, stroke ** 2 * (0.28 + 0.66 * broken));
    color = mix(color, cream, stroke ** 6 * broken * (0.26 + 0.24 * Math.cos(23 * wind)));
    for (const [sx, sy, radius] of [
      [0.18,0.18,0.044], [0.37,0.12,0.061], [0.49,0.10,0.029], [0.67,0.15,0.048],
      [0.74,0.36,0.038], [0.84,0.08,0.024], [0.92,0.19,0.084], [0.43,0.46,0.034],
    ]) {
      const dx = (u - sx) * 1.55, dy = v - sy;
      const r = Math.hypot(dx, dy) / radius;
      if (r > 1.7) continue;
      const theta = Math.atan2(dy, dx);
      const ring = (1 + Math.cos(22 * r + 0.7 * Math.sin(4 * theta))) / 2;
      color = mix(color, gold, Math.exp(-1.6 * r * r) * (0.42 + 0.58 * ring));
      color = mix(color, yellow, Math.max(0, 1 - r * 2.2));
      color = mix(color, cream, Math.max(0, 1 - r * 7));
      if (r < 1.35) {
        // Negative weights mark warm highlights. Each star brightens from
        // the centre out, out of phase with its neighbours.
        phase = 5 * r + 47 * sx + .3 * Math.sin(4 * theta);
        strength = -32 * (1 - r / 1.35) * (.6 + .4 * ring);
      }
    }
    const ridge = 0.7 + 0.043 * Math.sin(11 * u) + 0.023 * Math.sin(29 * u + 1);
    if (v > ridge) {
      strength = 0;
      const layer = Math.sin((v - ridge) * 97 + 2 * Math.cos(15 * u));
      color = mix([23, 44, 80], [53, 101, 125], 0.48 + 0.45 * layer);
    }
    const block = Math.floor(u * 54), roofX = Math.abs((u * 54) % 1 - 0.5);
    const street = 0.84 + 0.03 * Math.sin(8 * u) + (hash(block, 3) % 17) / 700;
    if (u > 0.37 && u < 0.94 && v > street + roofX * 0.037 && v < street + 0.075) {
      color = v < street + 0.023 ? [31,45,66] : [58,73,91];
      if (roofX < 0.12 && v > street + 0.039 && v < street + 0.047) color = gold;
    }
    if (Math.abs(u - 0.65) < Math.min(0.007, (v - 0.68) * 0.06) && v < 0.88) {
      strength = 0;
      color = [24,39,61];
    }
    // Asymmetric cypress silhouettes reach up from the foreground.
    for (const [root, tip, breadth] of [[0.33, 0.18, 0.046], [0.304, 0.48, 0.034], [0.36, 0.57, 0.026]]) {
      if (v < tip) continue;
      const h = (v - tip) / (1 - tip);
      const axis = root + 0.012 * Math.sin(10 * h) + 0.004 * Math.sin(35 * h);
      const edge = breadth * h ** 0.81 * (0.85 + 0.15 * Math.sin(42 * h));
      if (Math.abs(u - axis) < edge) {
        strength = 0;
        color = mix([14,30,43], [44,73,68], 0.45 + 0.4 * Math.sin(460 * (u - axis) + 16 * h));
      }
    }
    return { color: clampRgb(color), phase, strength };
  }
  function createCubeArt(cols, rows, name) {
    const image = new ImageData(cols, rows);
    if (name === "graphite") return graphite(cols, rows, image);

    // Cache the still painting and both motion masks. The sky moves while
    // the hills, village and cypresses retain their original pixels.
    const phase = new Float32Array(cols * rows);
    const strength = new Float32Array(cols * rows);
    const data = image.data;
    for (let i = 0; i < phase.length; i++) {
      const pixel = starry((i % cols + .5) / cols, (Math.floor(i / cols) + .5) / rows);
      phase[i] = pixel.phase;
      strength[i] = pixel.strength;
      data.set(pixel.color, 4 * i);
      data[4 * i + 3] = 255;
    }
    const still = data.slice();
    return (grid, time) => {
      const breeze = time / 910, glow = time / 780;
      const rise = Math.min(time / 950, 1);
      for (let i = 0; i < phase.length; i++) {
        if (strength[i] === 0) continue;
        const star = strength[i] < 0;
        const light = star ? -Math.cos(phase[i] - glow) :
          Math.cos(phase[i] - breeze) - Math.cos(phase[i]);
        const shift = strength[i] * light * rise;
        const j = 4 * i;
        data[j] = still[j] + shift * (star ? 1.25 : .82);
        data[j + 1] = still[j + 1] + shift;
        data[j + 2] = still[j + 2] + shift * (star ? .2 : .64);
      }
      grid.putImageData(image, 0, 0);
    };
  }
  function readStyle() {
    try {
      const saved = localStorage.getItem(KEY);
      return STYLES.includes(saved) ? saved : "off";
    } catch {
      return "off";
    }
  }
  function readPaused() {
    try { return localStorage.getItem(PAUSE_KEY) === "1"; } catch { return false; }
  }
  function motionMode() {
    if (style === "off") return "off";
    if (reduce.matches) return "reduced";
    if (document.hidden) return "hidden";
    if (paused) return "paused";
    return "running";
  }
  function syncMotion() {
    const row = document.getElementById("wallpaperMotionRow");
    const button = document.getElementById("wallpaperMotion");
    const label = document.getElementById("wallpaperMotionLabel");
    if (row) row.hidden = style === "off";
    if (!button || !label) return;
    const key = paused ? "继续壁纸动效" : "暂停壁纸动效";
    const text = tr(key);
    button.setAttribute("aria-pressed", String(paused));
    button.setAttribute("aria-label", text);
    label.textContent = text;
  }
  function applyMotion() {
    syncMotion();
    if (style === "off") return;
    if (motionMode() === "running") start();
    else halt();
  }
  function publish() {
    if (!field) return;
    const mode = motionMode();
    field.dataset.style = style;
    field.dataset.motion = mode;
    field.dataset.frames = String(frames);
    field.dataset.elapsed = String(Math.round(elapsed));
    document.documentElement.dataset.wallpaperMotion = mode;
  }
  // One scene pixel per cube. Scale the grid by whole cells and shade its
  // faces with a shared texture, keeping the animated work on a small canvas.
  function paintFrame() {
    if (!ctx || !scene) return;
    const { grid, render, cell, pattern } = scene;
    render(grid, elapsed);
    ctx.imageSmoothingEnabled = false;
    const canvas = grid.canvas;
    ctx.drawImage(canvas, 0, 0, canvas.width * cell, canvas.height * cell);
    ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, field.width, field.height);
    ctx.globalCompositeOperation = "source-over";
  }
  // Freeze exactly the displayed frame, without jumping back to the first.
  function halt() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    publish();
  }
  function loop(now) {
    if (motionMode() !== "running") return halt();
    // Keep the stepped animation at about 12 frames/s on fast displays.
    if (last && now - last < 80) {
      raf = requestAnimationFrame(loop);
      return;
    }
    if (!last) last = now;
    const delta = Math.min(160, now - last);
    last = now;
    elapsed += delta;
    raf = requestAnimationFrame(loop);
    paintFrame();
    frames += 1;
    publish();
  }
  function start() {
    if (motionMode() !== "running" || raf) return;
    last = 0;
    raf = requestAnimationFrame(loop);
  }
  function buildScene(width, height, name, dark, compact) {
    const pond = name === "lilies";
    const cell = cellSize(width, height, compact);
    const canvas = document.createElement("canvas");
    const cols = canvas.width = Math.ceil(width / cell);
    const rows = canvas.height = Math.ceil(height / cell);
    const grid = canvas.getContext("2d", { alpha: false });
    const render = pond ? createPond(cols, rows, dark, compact) : createCubeArt(cols, rows, name);
    return { grid, render, cell, pattern: cubePattern(cell, pond ? .55 : 1), style: name, dark, compact };
  }
  function ensureField() {
    if (field && field.isConnected) return field;
    field = document.createElement("canvas");
    field.id = "wallpaperField";
    field.setAttribute("aria-hidden", "true");
    document.body.prepend(field);
    sizeObserver.observe(field);
    ctx = field.getContext("2d", { alpha: false });
    return field;
  }
  function clearField() {
    halt();
    sizeObserver.disconnect();
    field?.remove();
    field = null;
    ctx = null;
    scene = null;
    delete document.documentElement.dataset.wallpaper;
    delete document.documentElement.dataset.wallpaperMotion;
  }
  function rebuild() {
    if (style === "off") return;
    ensureField();
    const width = field.clientWidth, height = field.clientHeight;
    const pond = style === "lilies";
    const dark = pond && document.documentElement.dataset.theme === "dark";
    const compact = pond && matchMedia("(max-width: 760px)").matches;
    if (width < 2 || height < 2) return;
    if (field.width !== width || field.height !== height || !scene || scene.style !== style ||
        scene.dark !== dark || scene.compact !== compact) {
      field.width = width;
      field.height = height;
      scene = buildScene(width, height, style, dark, compact);
      paintFrame();
    }
    start();
    publish();
  }
  function pressButtons() {
    for (const [id, value] of BUTTONS) {
      const button = document.getElementById(id);
      if (button) button.setAttribute("aria-pressed", String(style === value));
    }
  }
  function applyStyle(next, persist) {
    if (style !== next) elapsed = 0;
    style = STYLES.includes(next) ? next : "off";
    if (persist) {
      try { localStorage.setItem(KEY, style); } catch {}
    }
    pressButtons();
    if (style === "off") clearField();
    else {
      document.documentElement.dataset.wallpaper = style;
      rebuild();
    }
    syncMotion();
  }
  for (const [id, value] of BUTTONS) {
    const button = document.getElementById(id);
    if (button) button.addEventListener("click", () => applyStyle(value, true));
  }
  document.getElementById("wallpaperMotion")?.addEventListener("click", () => {
    paused = !paused;
    try { localStorage.setItem(PAUSE_KEY, paused ? "1" : "0"); } catch {}
    applyMotion();
  });
  reduce.addEventListener("change", applyMotion);
  document.addEventListener("visibilitychange", () => {
    if (style === "off") return;
    if (motionMode() === "running") start();
    else halt();
  });
  addEventListener("hanzlanguage", syncMotion);
  let resizeTimer = 0;
  function scheduleRebuild() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(rebuild, 80);
  }
  addEventListener("resize", scheduleRebuild, { passive: true });
  const sizeObserver = new ResizeObserver(scheduleRebuild);
  const themeObserver = new MutationObserver(() => {
    if (style === "lilies") rebuild();
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  addEventListener("storage", (event) => {
    if (event.key === KEY || event.key === null) applyStyle(event.key === null ? readStyle() : event.newValue, false);
    if (event.key === PAUSE_KEY || event.key === null) {
      paused = readPaused();
      applyMotion();
    }
  });
  paused = readPaused();
  applyStyle(readStyle(), false);
})();
