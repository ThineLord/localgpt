/* Each coordinate is one pixel on the wallpaper's cube grid. */
function createPond(w, h, dark, compact) {
  "use strict";
  const tau = Math.PI * 2;
  const size = Math.min(w / (compact ? 155 : 232), h / 180);
  const water = dark
    ? ["#06162b", "#0a2336", "#0d3144", "#113e50", "#164e60", "#215e70", "#306e80", "#428593", "#69a5a9", "#99c8ba", "#d2e5cb"]
    : ["#174355", "#215565", "#2b6e79", "#3c848c", "#54989b", "#6db1ae", "#89c6b8", "#a2d5c5", "#c8e2c9", "#f2e9c9", "#fff7de"];
  let seed = 142;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function layer(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext("2d");
  }
  function dot(g, x, y, color, length = 1) {
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), length, 1);
  }

  // Reflected trees frame a broken path of light. A few extra columns allow
  // the rows to slide independently without wrapping the edge of the pond.
  const lake = layer(w + 8, h);
  for (let y = 0; y < h; y++) {
    const v = y / h, drift = random() * 2 - 1;
    for (let x = 0; x < w + 8; x++) {
      const ripple = Math.sin(x * .13 + y * .74) + Math.sin(y * .31 - x * .06) + drift;
      const u = (x - 4 + ripple * 1.6) / w;
      const light = .42 + .17 * v - .056 * Math.sin(v * 6);
      const sky = Math.max(0, 1 - Math.abs(u - light) * 2.55);
      const trees = Math.sin(u * 25 + v * 3) + .5 * Math.cos(69 * u - 2 * v) + .34 * Math.sin(121 * u);
      const dither = ((x + y) & 1) ? .18 : -.18;
      const shade = 1.65 + sky * (7.6 - v * 4) + trees * .95 + ripple * .38 + dither;
      dot(lake, x, y, water[Math.max(0, Math.min(10, Math.floor(shade)))]);
    }
  }

  // Pixel sprites use the same petal shapes in rose and ivory palettes.
  const flower = [
    "............1............",
    ".......1...121...1.......",
    ".......12..123..21.......",
    "....1..123.123.221..1....",
    "....12..123234321..21....",
    "....122.123434321.221....",
    ".11..123.2344432.321..11.",
    "..122.1233456543321.221..",
    "...1222335677765332221...",
    "....12334678787643321....",
    "11...233456777654332...11",
    "..112223345565543322211..",
    "....11223342224332211....",
    "......1122211122211......",
    ".........2223222.........",
  ];
  const rose = ["", "#ffe6de", "#ffb9c6", "#f480a0", "#cb527d", "#943f67", "#e57f39", "#ffc543", "#fff4a4"];
  const ivory = ["", "#fff9dd", "#ffe0c4", "#f7b5a4", "#cd787e", "#984c60", "#eb8330", "#ffcc49", "#ffffaa"];
  const greens = [
    ["#092c38", "#10453d", "#21634b", "#40855d", "#77a464", "#b6c471"],
    ["#0c2a3b", "#123c42", "#1c5952", "#277866", "#50a382", "#8ecc9a"],
    ["#132d41", "#163d47", "#28585b", "#3f7671", "#6e9d83", "#a8bc84"],
  ];
  function pad(g, x, y, r) {
    const colors = greens[Math.floor(random() * greens.length)];
    const cut = random() * tau;
    const ry = Math.max(2, Math.round(r * (.39 + random() * .16)));
    for (let j = -ry; j <= ry; j++) {
      for (let i = -r; i <= r; i++) {
        const u = i / r, v = j / ry;
        const a = Math.atan2(v, u);
        const d = u * u + v * v;
        if (d > 1 + .06 * Math.sin(a * 7 + cut) || (d > .02 && Math.cos(a - cut) > .973)) continue;
        const vein = Math.cos(a * 11 + d) > .92 && d < .72;
        const l = 2.65 - v * 1.65 - .47 * u + (vein ? .7 : 0) + random() * .65;
        const shade = d > .8 ? (j < 0 ? 5 : 1) : Math.min(4, Math.floor(l));
        dot(g, x + i, y + j + 1, colors[0]);
        dot(g, x + i, y + j, colors[shade]);
      }
    }
  }
  function cluster(u, v, scale, count, petals) {
    const r = Math.max(4, Math.round(scale * size));
    const reach = r * 3;
    const g = layer(reach * 2 + 1, reach + 1);
    const x = reach, y = Math.floor(reach / 2);
    for (let i = 0; i < count; i++) {
      const a = random() * tau, d = r * (.86 + random() * 1.4);
      pad(g, x + d * Math.cos(a), y + .45 * d * Math.sin(a), Math.max(3, Math.round(r * (.25 + random() * .45))));
    }
    pad(g, x + r * .72, y - r * .18, r);
    pad(g, x - r * .63, y + r * .14, Math.round(r * .85));
    if (petals) {
      const sprite = layer(25, 15);
      flower.forEach((line, row) => {
        for (let col = 0; col < line.length; col++) {
          if (line[col] !== ".") dot(sprite, col, row, petals[line[col]]);
        }
      });
      const radius = Math.max(4, Math.round(r * .82));
      const height = Math.round(radius * 1.2);
      g.imageSmoothingEnabled = false;
      g.drawImage(sprite.canvas, x - radius, y - height + 2, 2 * radius + 1, height);
    }
    return { x: Math.round(u * w), y: Math.round(v * h), r, image: g.canvas, petals, phase: random() * tau };
  }

  // Keep the layout stable when the sidebar opens or the pixel grid changes.
  seed = 753;
  const islands = [
    cluster(.025, .095, 10, 12), cluster(.17, .21, 7, 5, ivory),
    cluster(.925, .16, 11, 10, rose), cluster(.73, .29, 13, 7, ivory),
    cluster(1, .61, 9, 5), cluster(.95, .94, 16, 11),
    cluster(.095, compact ? .52 : .62, 10, 9, ivory),
    cluster(.29, compact ? .65 : .75, 17, 8, rose), cluster(.01, .97, 19, 10),
  ];
  const lights = Array.from({ length: Math.round(w * h / 215) }, () => ({
    x: random() * w, y: random() * h, offset: random(), speed: .12 + random() * .24,
  }));

  function ripple(g, x, y, radius, t) {
    g.globalAlpha = Math.sin(t * Math.PI) * .72;
    const r = Math.round(radius * t);
    for (let i = -r; i <= r; i++) {
      const dy = Math.round(.32 * Math.sqrt(r * r - i * i));
      if ((i + r) % 15 < 12) dot(g, x + i, y + dy, water[9]);
      if ((i + r) % 19 > 5) dot(g, x + i, y - dy, water[7]);
    }
    g.globalAlpha = 1;
  }

  return function animate(g, time) {
    const s = time / 1000;
    for (let y = 0; y < h; y++) {
      const wave = Math.sin(y * .31 + s * 1.15) + Math.sin(y * .12 - s * .68);
      g.drawImage(lake.canvas, 4 + Math.round(wave), y, w, 1, 0, y, w, 1);
    }
    for (const { x, y, speed, offset } of lights) {
      const t = (s * speed + offset) % 1;
      const p = Math.sin(Math.PI * t);
      const gleam = Math.abs(x / w - .42 - .17 * y / h) < .18;
      const length = Math.round(p * (gleam ? 6 : 3));
      if (!length) continue;
      const left = x - length / 2 + 4 * t;
      g.globalAlpha = p * (gleam ? .54 : .25);
      dot(g, left, y, water[10], length);
      if (p > .93 && offset > .75) {
        g.globalAlpha = 1;
        dot(g, left + 1, y, "#fff2ba");
        if (p > .99) {
          dot(g, left, y, "#fff2ba", 3);
          dot(g, left + 1, y - 1, "#fff2ba");
          dot(g, left + 1, y + 1, "#fff2ba");
        }
      }
    }
    g.globalAlpha = 1;
    // A second, smaller wave follows each drop.
    for (const [u, v, period] of [[.46, .23, 4.7], [.72, .72, 5.2]]) {
      const t = (s / period + v) % 1;
      ripple(g, w * u, h * v, 30 * size, t);
      if (t > .18) ripple(g, w * u, h * v, 24 * size, (t - .18) / .82);
    }
    for (const { x, y, r, image, petals, phase } of islands) {
      const dx = Math.round(Math.sin(s * .82 + phase));
      const dy = Math.round(Math.sin(s * 1.13 + phase) * .68);
      if (petals) {
        ripple(g, x, y, r * 2.85, (s / 5.8 + phase / tau) % 1);
        // Reflect broken strips of the petals, rippling away from their roots.
        for (let j = 0; j < r; j++) {
          g.globalAlpha = .4 * (1 - j / r);
          const drift = Math.round(Math.sin(j * .94 - s * 2.4) * (1 + j * .22));
          g.drawImage(image, r * 2, Math.floor(r * 1.5) - j, r * 2, 1, x - r + dx + drift, y + dy + j + 3, r * 2, 1);
        }
        g.globalAlpha = 1;
      }
      g.drawImage(image, x - 3 * r + dx, y - Math.floor(r * 1.5) + dy);
    }
    // A few motes drift above the leaves on a slower clock than the water.
    for (let i = 0; i < 12; i++) {
      const a = s * .48 + i * 9.3;
      const x = w * ((i * .618) % 1) + Math.sin(a) * 6;
      const y = h * (.49 + .34 * Math.sin(i * 2.71)) + Math.sin(a * 1.63) * 4;
      const light = (.5 + .5 * Math.cos(a * 2.7)) ** 2;
      g.globalAlpha = light * .25;
      dot(g, x - 1, y, "#ffdc72", 3);
      dot(g, x, y - 1, "#ffdc72");
      dot(g, x, y + 1, "#ffdc72");
      g.globalAlpha = light;
      dot(g, x, y, "#fff7ae");
    }
    g.globalAlpha = 1;
  };
}
