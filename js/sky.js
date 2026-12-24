// Draws the hero sky from one hour of forecast data. Decorative: the numbers are in the text.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;

// Sun altitude -> [top, middle, horizon] colours. Kept deep enough for white text.
const SKIES = [
  [-18, [5, 9, 26], [10, 22, 48], [20, 44, 70]],
  [-8, [12, 20, 54], [34, 48, 98], [92, 84, 130]],
  [-2, [26, 42, 92], [98, 80, 132], [226, 128, 100]],
  [4, [32, 78, 138], [84, 126, 170], [240, 176, 122]],
  [15, [22, 88, 156], [54, 130, 190], [148, 196, 220]],
];

function skyColours(sun, cloud) {
  let i = 0;
  while (i < SKIES.length - 2 && sun > SKIES[i + 1][0]) i++;
  const [a, b] = [SKIES[i], SKIES[i + 1]];
  const t = clamp((sun - a[0]) / (b[0] - a[0]));
  return [1, 2, 3].map((k) => {
    const c = a[k].map((v, n) => mix(v, b[k][n], t));
    const grey = (c[0] + c[1] + c[2]) / 3;
    return `rgb(${c.map((v, n) => Math.round(mix(v, grey * [0.82, 0.92, 1.08][n], cloud * 0.6))).join()})`;
  });
}

function sprite(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'));
  return c;
}

const curtain = (bottom, top) => sprite(1, 128, (g) => {
  const f = g.createLinearGradient(0, 0, 0, 128);
  f.addColorStop(0, `rgba(${top},0)`);
  f.addColorStop(0.45, `rgba(${top},.35)`);
  f.addColorStop(0.85, `rgba(${bottom},.9)`);
  f.addColorStop(1, `rgba(${bottom},0)`);
  g.fillStyle = f;
  g.fillRect(0, 0, 1, 128);
});

const glow = (rgb) => sprite(128, 128, (g) => {
  const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  f.addColorStop(0, `rgba(${rgb},1)`);
  f.addColorStop(0.4, `rgba(${rgb},.45)`);
  f.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = f;
  g.fillRect(0, 0, 128, 128);
});

export function createSky(canvas) {
  const g = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const curtains = [curtain('74,240,160', '150,90,240'), curtain('60,220,190', '90,110,250'), curtain('150,250,130', '230,80,170')];
  const cloudDay = glow('206,218,230');
  const cloudNight = glow('62,76,104');
  const sunGlow = glow('255,214,140');
  const rnd = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
  const stars = Array.from({ length: 220 }, (_, i) => [rnd(i), rnd(i + 500) * 0.8, 0.4 + rnd(i + 900) * 1.2, rnd(i + 1300) * 7]);
  const puffs = Array.from({ length: 26 }, (_, i) => [rnd(i + 60), 0.05 + rnd(i + 70) * 0.45, 0.6 + rnd(i + 80) * 0.8]);
  const drops = Array.from({ length: 160 }, (_, i) => [rnd(i + 20), rnd(i + 40), 0.6 + rnd(i + 30) * 0.8]);

  let w = 0;
  let h = 0;
  let front = '#0b1220';
  let visible = true;
  let frame = 0;
  let last = 0;
  let started = false;
  let target = { sun: -20, cloud: 0.1, rain: 0, temp: -5, wind: 2, aurora: 0.9 };
  let s = { ...target };

  function hills(base, height, seed, colour, trees) {
    const y = (x) => base - height * (0.5 + 0.3 * Math.sin(x * 0.004 + seed) + 0.2 * Math.sin(x * 0.011 + seed * 2));
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 8; x += 8) g.lineTo(x, y(x));
    g.lineTo(w, h);
    g.fill();
    if (!trees) return;
    g.beginPath();
    for (let i = 0, x = 0; x < w; i++, x += 7 + rnd(i + seed) * 16) {
      const size = 12 + rnd(i + seed * 9) * 24;
      const foot = y(x) + 4;
      g.moveTo(x - size * 0.24, foot);
      g.lineTo(x, foot - size);
      g.lineTo(x + size * 0.24, foot);
    }
    g.fill();
  }

  function draw(t) {
    const dark = clamp((-s.sun - 3) / 9);
    const clear = clamp((1 - s.cloud) * 1.15); // overcast hides stars and aurora
    const f = g.createLinearGradient(0, 0, 0, h);
    skyColours(s.sun, s.cloud).forEach((c, i) => f.addColorStop([0, 0.5, 0.92][i], c));
    g.fillStyle = f;
    g.fillRect(0, 0, w, h);

    if (dark > 0) {
      g.fillStyle = '#fff';
      for (const [x, y, r, p] of stars) {
        g.globalAlpha = dark * clear * (0.55 + 0.45 * Math.sin(t * 1.3 + p));
        g.fillRect(x * w, y * h, r * 1.4, r * 1.4);
      }
    }

    const strength = s.aurora * dark * clear;
    if (strength > 0.01) {
      g.globalCompositeOperation = 'lighter';
      curtains.forEach((img, b) => {
        for (let x = 0; x < w; x += 4) {
          const u = x * 0.0032 + b * 2.1;
          const foot = h * (0.64 - b * 0.1) + Math.sin(u + t * 0.16) * h * 0.1 + Math.sin(u * 2.7 - t * 0.23) * h * 0.04;
          const ray = 0.5 + 0.28 * Math.sin(x * 0.045 + t * 0.7 + b) + 0.22 * Math.sin(x * 0.11 - t * 0.45);
          const fold = 0.5 + 0.5 * Math.sin(u * 1.4 - t * 0.12 + b);
          const tall = h * (0.26 + 0.24 * ray);
          g.globalAlpha = strength * fold * (0.35 + 0.65 * ray) * (b ? 0.75 : 1);
          g.drawImage(img, x, foot - tall, 4, tall);
        }
      });
      g.globalCompositeOperation = 'source-over';
    }

    const sunUp = clamp((s.sun + 5) / 6) * (1 - s.cloud * 0.8);
    if (sunUp > 0) {
      const size = Math.min(w, h) * 0.7;
      g.globalAlpha = sunUp;
      g.drawImage(sunGlow, w * 0.76 - size / 2, h * (0.74 - clamp(s.sun / 50) * 0.55) - size / 2, size, size);
    }

    const shown = puffs.length * s.cloud;
    puffs.forEach(([x, y, k], i) => {
      const alpha = clamp(shown - i);
      if (!alpha) return;
      const cw = 420 * k;
      const span = w + cw * 2;
      const px = ((x * span + t * (2 + s.wind * 2.2) * k) % span) - cw;
      for (const [img, a] of [[cloudDay, 1 - dark], [cloudNight, dark]]) {
        g.globalAlpha = alpha * a * 0.5;
        g.drawImage(img, px, y * h, cw, cw * 0.36);
        g.drawImage(img, px + cw * 0.25, y * h - cw * 0.07, cw * 0.55, cw * 0.32);
      }
    });

    g.globalAlpha = 1;
    hills(h * 0.9, h * 0.2, 1.4, `rgba(${dark > 0.5 ? '12,24,44' : '34,62,88'},.75)`, false);
    hills(h * 0.97, h * 0.12, 4.2, dark > 0.5 ? '#07101f' : '#16304a', true);

    if (s.rain > 0.02) {
      const snow = s.temp <= 0.5;
      const count = Math.ceil(drops.length * clamp(0.25 + s.rain / 3));
      g.fillStyle = '#fff';
      g.strokeStyle = 'rgba(205,225,245,.5)';
      g.globalAlpha = snow ? 0.85 : 1;
      g.beginPath();
      for (const [x, y, k] of drops.slice(0, count)) {
        const py = ((y + t * k * (snow ? 0.07 : 0.9)) % 1) * h;
        const drift = snow ? Math.sin(t + y * 20) * 12 : 0;
        const px = (x * w + drift + py * s.wind * 0.03) % w;
        if (snow) g.fillRect(px, py, k * 2.6, k * 2.6);
        else { g.moveTo(px, py); g.lineTo(px + s.wind * 0.5, py + 14 * k); }
      }
      g.stroke();
      g.globalAlpha = 1;
    }
    hills(h + 2, h * 0.07, 2.6, front, false);
  }

  function tick(ms) {
    frame = 0;
    if (ms - last >= 30) { // about 30 fps is plenty for a slow sky
      const ease = 1 - Math.exp(-Math.min(ms - last, 200) / 260);
      for (const k in s) s[k] = mix(s[k], target[k], ease);
      last = ms;
      draw(ms / 1000);
    }
    schedule();
  }

  function schedule() {
    if (still.matches) {
      s = { ...target };
      if (w) draw(40);
    } else if (visible && !frame) frame = requestAnimationFrame(tick);
  }

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    front = getComputedStyle(document.body).backgroundColor;
    if (w) draw(last / 1000 || 40);
    schedule();
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; schedule(); }).observe(canvas);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', resize);
  still.addEventListener('change', schedule);

  return {
    /** hour: a record from buildHours. needKp: Kp needed at this place. */
    show(hour, needKp) {
      target = {
        sun: hour.sun,
        cloud: clamp((hour.cloud ?? 0) / 100),
        rain: hour.rain ?? 0,
        temp: hour.temp ?? 5,
        wind: hour.wind ?? 0,
        aurora: hour.kp === null ? 0 : clamp((hour.kp - needKp + 1.5) / 3),
      };
      if (!started) s = { ...target }; // the first real sky appears at once, later ones ease in
      started = true;
      schedule();
    },
  };
}
