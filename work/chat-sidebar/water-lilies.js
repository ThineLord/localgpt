/* Paint the pond once. Only the glints and expanding rings move over the cached painting. */
function paintWaterLilies(base, dark, compact) {
  "use strict";
  const c = base.getContext("2d", { alpha: false });
  const { width: w, height: h } = base;
  const unit = Math.min(w / (compact ? 770 : 980), h / 770);
  const tau = Math.PI * 2;
  // A stable seed keeps the same flowers and highlights when returning from Settings.
  let seed = 142;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function oval(g, x, y, rx, ry, fill) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, tau);
    g.fillStyle = fill;
    g.fill();
  }
  function glow(g, x, y, rx, ry, color) {
    if (!rx || !ry) return;
    g.save();
    g.translate(x, y);
    g.scale(rx, ry);
    const light = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    light.addColorStop(0, color);
    light.addColorStop(1, color.slice(0, 7) + "00");
    g.fillStyle = light;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  // Reflected sky and shadowed banks. Refract a small image rather than
  // sampling every display pixel or reading back the live animation canvas.
  function water() {
    const sky = document.createElement("canvas");
    const scale = Math.min(1, Math.sqrt(650000 / (w * h)));
    const sw = sky.width = Math.ceil(w * scale);
    const sh = sky.height = Math.ceil(h * scale);
    const g = sky.getContext("2d", { willReadFrequently: true });
    const gradient = g.createLinearGradient(0, 0, 0, sh);
    gradient.addColorStop(0, dark ? "#162f39" : "#739b9b");
    gradient.addColorStop(0.35, dark ? "#17434c" : "#94c6bd");
    gradient.addColorStop(1, dark ? "#061b2a" : "#407887");
    g.fillStyle = gradient;
    g.fillRect(0, 0, sw, sh);
    glow(g, sw * .43, sh * .03, sw * .41, sh * .55, dark ? "#5c85a1" : "#f5dfce");
    glow(g, sw * .64, sh * .62, sw * .49, sh * .52, dark ? "#4269a095" : "#b7bdd7b3");
    glow(g, sw * .66, sh * .77, sw * .22, sh * .38, dark ? "#c2a9c148" : "#f5d4ce9c");
    glow(g, sw * .25, sh * .67, sw * .39, sh * .61, dark ? "#23897b87" : "#83baa3");
    for (let i = 0; i < 330; i++) {
      const u = random(), v = random();
      const edge = Math.abs(u - .54 + .15 * Math.sin(v * 5.8));
      const shade = edge > .07 + random() * .43;
      const color = shade ? (dark ? "#021722a8" : "#184c5c85")
        : (random() < .48 ? "#ffdeb91b" : "#afeffa21");
      glow(g, sw * u, sh * v, sw * (.004 + random() * .061), sh * (.04 + random() * .3), color);
    }
    glow(g, sw * .415, sh * .08, sw * .2, sh * .42, dark ? "#ffeace8f" : "#ffffede0");
    glow(g, sw * .59, sh * .49, sw * .7, sh * .21, dark ? "#091d2a92" : "#bcdfdb64");
    glow(g, sw * .5, sh * 1.08, sw * .9, sh * .33, dark ? "#031528f2" : "#2b545c94");
    for (let i = 0; i < 55; i++) {
      const x = sw * random(), y = sh * random();
      glow(g, x, y, sw * (.03 + random() * .21), sh * (.015 + random() * .04), dark ? "#08203337" : "#3f7a7634");
    }
    const skyPixels = g.getImageData(0, 0, sw, sh).data;
    const image = g.createImageData(sw, sh);
    // Overlapping sheets of horizontal ripples break up vertical reflections.
    let drift = 0;
    for (let y = 0; y < sh; y++) {
      const depth = .35 + y / sh;
      drift = drift * .76 + (random() - .5) * 8;
      for (let x = 0; x < sw; x++) {
        const wave = Math.sin(y * .43 + 2 * Math.sin(x * .022 + y * .064) + 1.4 * Math.sin(x * .051 - y * .011))
          + .6 * Math.sin(y * .91 + x * .062) + .24 * Math.sin(y * 1.7 - x * .15);
        const dx = (drift + wave * 4 + (random() - .5) * 3) * depth * sw / 900;
        const sx = Math.min(sw - 1, Math.max(0, Math.round(x + dx)));
        const sy = Math.min(sh - 1, Math.max(0, Math.round(y + wave * 7 * depth)));
        const grain = (random() - .5) * 10 + wave * 1.08;
        const i = (y * sw + x) * 4;
        const source = (sy * sw + sx) * 4;
        for (let k = 0; k < 3; k++) image.data[i + k] = skyPixels[source + k] + grain;
        image.data[i + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
    c.drawImage(sky, 0, 0, w, h);
  }

  function ring(g, x, y, r, color, start = 0, arc = tau) {
    g.beginPath();
    g.ellipse(x, y, r, r * .26, 0, start, start + arc);
    g.lineWidth = Math.max(.7, unit * .8);
    g.strokeStyle = color;
    g.stroke();
  }
  function pad(x, y, r) {
    const tone = random();
    const green = tone < .3 ? ["#a3ab60", "#4a6c45", "#18393a"]
      : tone < .68 ? ["#71a086", "#2f6959", "#0b3336"] : ["#759891", "#3b6261", "#142d38"];
    glow(c, x, y + r * .09, r * 1.29, r * .55, "#000e1bdf");
    c.save();
    c.translate(x, y);
    c.rotate((random() - .5) * .24);
    c.scale(r, r * (.29 + random() * .19));
    const notch = random() * tau;
    const tilt = random() * tau;
    const leaf = new Path2D();
    leaf.moveTo(0, 0);
    for (let i = 0; i <= 100; i++) {
      const a = notch + (tau - .23) * i / 100;
      const edge = 1 + .045 * Math.sin(a * 5 + tilt) + .02 * Math.cos(a * 11) + random() * .024;
      leaf.lineTo(Math.cos(a) * edge, Math.sin(a) * edge);
    }
    leaf.closePath();
    const lacquer = c.createLinearGradient(-.3, -1, .55, 1);
    lacquer.addColorStop(0, green[0]);
    lacquer.addColorStop(.43, green[1]);
    lacquer.addColorStop(1, green[2]);
    c.save();
    c.translate(0, .085);
    c.fillStyle = "#0b2129ac";
    c.fill(leaf);
    c.restore();
    c.fillStyle = lacquer;
    c.fill(leaf);
    c.strokeStyle = "#ffefae54";
    c.lineWidth = .017;
    c.stroke(leaf);
    c.clip(leaf);
    for (let i = 0; i < 26; i++) {
      const angle = i * tau / 26;
      c.rotate(tau / 26);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(.5, .08, 1, Math.sin(angle) * .1);
      c.lineWidth = .008;
      c.strokeStyle = "#ededa124";
      c.stroke();
    }
    for (let i = 0; i < 38; i++) {
      oval(c, random() * 2 - 1, random() * 2 - 1, .08 * random(), .04, "#d6e49718");
    }
    glow(c, -.45, -.52, 1.2, .78, "#d0eda326");
    if (tone > .54 && r > 30 * unit) {
      // A few drops of dew catch the light along the veins.
      const dx = Math.sin(tilt) * .5, dy = Math.cos(tilt) * .5;
      oval(c, dx, dy, .049, .087, "#0a353387");
      glow(c, dx + .01, dy + .02, .045, .06, "#edfdb5da");
      oval(c, dx - .018, dy - .04, .014, .023, "#fffde2");
    }
    c.restore();
  }

  // A fan of upright back petals, a warm centre and a lower, curling front row.
  function bloom(x, y, size, rose) {
    for (let i = 0; i < 65; i++) {
      const d = random();
      c.globalAlpha = (1 - d) * .26;
      oval(c, x + (random() - .5) * size * (1.1 + d), y + size * (.12 + d * 1.8),
        random() * size * .38, size * .012, rose ? "#fda6ab" : "#fff1cd");
    }
    c.globalAlpha = 1;
    glow(c, x, y, size * 1.5, size * .48, "#051624eb");
    glow(c, x, y - size * .45, size * 1.64, size * 1.2, "#ffd6b738");
    c.save();
    c.translate(x, y);
    c.scale(size, size * (rose ? .94 : .78));
    c.rotate((random() - .5) * .24);
    function petals(count, length, width, tilt, sweep) {
      for (let i = 0; i < count; i++) {
        const a = (i / (count - 1) - .5) * sweep + (random() - .5) * .12;
        c.save();
        c.rotate(a);
        const splay = Math.sin(a);
        c.scale(width, length * (.79 + random() * .22));
        const tip = tilt * Math.cos(i * 7) + splay * .25;
        c.beginPath();
        c.moveTo(0, .05);
        c.bezierCurveTo(-.78, -.32, -.35, -.74, tip, -1);
        c.bezierCurveTo(.25, -.68, .81, -.28, 0, .05);
        const petal = c.createLinearGradient(-.16, 0, .04, -.92);
        petal.addColorStop(0, rose ? "#8a244e" : "#b45c62");
        petal.addColorStop(.32, rose ? "#d55b83" : "#f3ab9d");
        petal.addColorStop(.67, rose ? "#ffadbd" : "#fbe1cb");
        petal.addColorStop(1, rose ? "#ffe2d1" : "#fffbe8");
        c.fillStyle = petal;
        c.fill();
        c.clip();
        glow(c, -.32, -.46, .63, .49, "#fffdea96");
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(-.23, -.45, tip, -1);
        c.lineWidth = .027;
        c.strokeStyle = "#fffbeb69";
        c.stroke();
        c.restore();
      }
    }
    petals(11, 1, .38, -.27, 3.12);
    petals(8, .76, .42, .14, 2.66);
    oval(c, 0, -.09, .24, .114, "#cb7318");
    for (let i = 0; i < 48; i++) {
      const dx = (random() - .5) * .46, dy = -.1 - random() * .136;
      oval(c, dx, dy, .011, .038, i % 3 ? "#ffe690" : "#fea82e");
    }
    glow(c, 0, -.17, .39, .26, "#ffdf638f");
    c.scale(1, -.38);
    petals(7, .82, .67, 0, 3);
    c.restore();
  }

  water();
  // Decouple the arrangement of leaves from the water's pixel count.
  seed = 2549574194;
  for (let i = 0; i < 4600; i++) {
    const u = random(), v = random();
    const sun = Math.abs(u - .41 - v * .22) < random() * .25;
    const r = unit * (.7 + v) * random() ** 2;
    oval(c, u * w, v * h, r * 18, r * .84, sun ? "#fffdd62c" : "#a6d9ca17");
  }
  // Frame the open water. On phones the composer sits at the bottom.
  function cluster(u, v, scale, count, flower = 0, rose = false) {
    const x = u * w, y = v * h, r = unit * scale;
    for (let j = 0; j < 5; j++) {
      ring(c, x, y, r * (1.6 + j * .44), "#cdffef42", random() * tau, random() * 3);
    }
    for (let j = 0; j < count; j++) {
      const a = random() * tau, d = r * (.92 + random() * 2.65);
      pad(x + Math.cos(a) * d, y + Math.sin(a) * d * .42, r * (.24 + random() * .69));
    }
    pad(x - r * .65, y + r * .1, r * .79);
    pad(x + r * .74, y - r * .17, r);
    if (flower) bloom(x, y, r * flower, rose);
  }
  cluster(.04, .11, 39, 14);
  cluster(.19, .22, 30, 5, .7);
  cluster(.89, .17, 46, 17, .66, true);
  cluster(.73, .29, 54, 9, .92);
  cluster(1, .59, 37, 5);
  cluster(.96, .93, 80, 16);
  cluster(.105, compact ? .53 : .63, 45, 12, .8);
  cluster(.29, compact ? .65 : .74, 78, 14, .97, true);
  cluster(.04, .96, 89, 9);
  for (let i = 0; i < 220; i++) {
    const x = random() * w, y = random() * h, r = random() ** 2 * unit;
    glow(c, x, y, r * 9, r * 6, "#ffe2a12c");
    oval(c, x, y, r * 2.2, r * 1.2, "#fff7cda6");
  }

  const glints = Array.from({ length: 42 }, () => ({
    x: w * (.16 + random() * .68), y: h * random(),
    start: random(), period: 4400 + random() * 4700,
    size: (.4 + random() * .7) * unit,
  }));
  return function shimmer(g, time) {
    for (const { x, y, start, period, size } of glints) {
      const t = (time / period + start) % 1;
      const p = Math.sin(t * Math.PI) ** 4;
      if (p < .03) continue;
      g.globalAlpha = p * .88;
      glow(g, x, y, size * 15, size * 7, "#fff3af55");
      oval(g, x, y, p * size * 5, size, "#fffedb");
    }
    for (const [u, v, offset] of [[.44, .26, 0], [.74, .73, .5]]) {
      const t = (time / 9700 + offset) % 1;
      g.globalAlpha = Math.sin(t * Math.PI) ** 2 * .36;
      ring(g, w * u, h * v, (12 + t * 88) * unit, "#cff8ed");
      ring(g, w * u, h * v, (5 + t * 79) * unit, "#c8f4ecaa");
    }
    g.globalAlpha = 1;
  };
}
