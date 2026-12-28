/*
 * project-viz.js: small animated thumbnails for research / project rows.
 *
 * Usage:  <canvas class="viz" data-viz="keypose"></canvas>
 *         <script src="js/project-viz.js"></script>
 *
 * Kinds: keypose, m3cp, ct, crazystack, parking, pomcp
 * Options (data attributes on the canvas):
 *   data-play="hover"   animate only while the row is hovered (Jon Barron style),
 *                       otherwise show a still frame. Default: always animate.
 * Colors come from CSS custom properties (plain hex) on the canvas or an ancestor:
 *   --viz-bg --viz-ink --viz-muted --viz-soft --viz-blue --viz-orange
 * The canvas is square: give it a CSS width (e.g. 160px) and it sizes itself.
 */
(function () {
  'use strict';

  /* ---------- helpers ---------- */
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, u) => a + (b - a) * u;
  const ease = u => (u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2);
  const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  function hx(c) {
    c = String(c).trim().replace('#', '');
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    const n = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16));
    return n.some(isNaN) ? [128, 128, 128] : n;
  }
  const mixA = (A, B, u) => A.map((v, i) => v + (B[i] - v) * u);
  const rgb = (A, a) => (a === undefined ? `rgb(${A.map(Math.round).join(',')})` : `rgba(${A.map(Math.round).join(',')},${a})`);
  function line(ctx, pts) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
  }
  function dot(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  function catmull(P, i, u) {
    const n = P.length, p0 = P[(i - 1 + n) % n], p1 = P[i % n], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    const u2 = u * u, u3 = u2 * u;
    return [0, 1].map(k => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3));
  }
  function colors(el) {
    const cs = getComputedStyle(el);
    const g = (n, d) => (cs.getPropertyValue(n).trim() || d);
    const C = {
      bg: g('--viz-bg', '#f3f5f8'), ink: g('--viz-ink', '#222831'), muted: g('--viz-muted', '#c3ccd8'),
      soft: g('--viz-soft', '#e2e8f0'), blue: g('--viz-blue', '#1772d0'), orange: g('--viz-orange', '#f09228')
    };
    C.A = {};
    for (const k in C) if (k !== 'A') C.A[k] = hx(C[k]);
    return C;
  }

  /* ---------- 1. One-shot imitation via key poses ---------- */
  const keypose = {
    period: 7.4, still: 3.4,
    init() {
      const P = [[0.56, 0.44], [0.47, 0.56], [0.47, 0.74], [0.63, 0.42], [0.80, 0.74], [0.80, 0.54]];
      const tol = { 1: [0.10, 0.10], 2: [0.05, 0.035], 3: [0.17, 0.07], 4: [0.05, 0.035] };
      // timeline: [from index, to index (same = dwell), duration]
      const tl = [[0, 1, 1.0], [1, 2, 0.8], [2, 2, 0.45], [2, 3, 1.1], [3, 4, 1.1], [4, 4, 0.45], [4, 5, 0.6], [5, 0, 1.4], [0, 0, 0.5]];
      let acc = 0;
      tl.forEach(s => { s.push(acc); acc += s[2]; });
      const demo = [];
      for (let i = 0; i < P.length; i++) for (let k = 0; k < 16; k++) demo.push(catmull(P, i, k / 16));
      demo.push(demo[0]);
      return { P, tol, tl, demo, base: [0.14, 0.70], L1: 0.30, L2: 0.42 };
    },
    draw(ctx, t, D, C) {
      const { P, tol, tl, base, L1, L2 } = D;
      ctx.fillStyle = C.bg; ctx.fillRect(0, 0, 1, 1);
      // state along timeline
      let ee = P[0], grip = 1, phase = 0, holding = false, cubeAt = [0.47, 0.75], cubeA = 1;
      const reached = new Set();
      for (let j = 0; j < tl.length; j++) {
        const [a, b, d, s0] = tl[j];
        if (t >= s0 + d) { if (tol[b]) reached.add(b); continue; }
        const u = clamp((t - s0) / d, 0, 1);
        phase = j;
        if (a === b) {
          ee = P[a];
          if (a === 2) grip = 1 - ease(u);
          if (a === 4) grip = ease(u);
          if (a === 2 && u > 0.6) holding = true;
          if (a === 4 && u < 0.4) holding = true;
        } else {
          ee = catmull(P, a, u);
        }
        break;
      }
      if (phase >= 3 && phase <= 4) { grip = 0; holding = true; }
      if (phase > 5) grip = 1;
      if (phase >= 5 && !holding) cubeAt = [0.80, 0.75];
      if (phase === 7) { const u = (t - tl[7][3]) / tl[7][2]; cubeAt = [0.80, 0.75]; cubeA = 1 - clamp(u * 2, 0, 1); }
      if (phase === 8 || phase < 3 && !holding) { cubeAt = [0.47, 0.75]; cubeA = phase === 8 ? seg(t, tl[8][3], tl[8][3] + 0.4) : 1; }
      // learned policy tracks the key poses loosely
      const wob = 0.006 * Math.sin(t * 6.1) * (phase === 2 || phase === 5 ? 0 : 1);
      const E = [ee[0] + wob, ee[1] + wob * 0.6];
      if (holding) { cubeAt = [E[0], E[1] + 0.01]; cubeA = 1; }

      // table
      ctx.fillStyle = C.soft; ctx.fillRect(0, 0.78, 1, 0.22);
      ctx.strokeStyle = C.muted; ctx.lineWidth = 0.008; line(ctx, [[0, 0.78], [1, 0.78]]);
      // goal marker
      ctx.strokeStyle = rgb(C.A.orange, 0.55); ctx.lineWidth = 0.006; line(ctx, [[0.75, 0.792], [0.85, 0.792]]);
      // demonstration (one demo, ghosted)
      ctx.setLineDash([0.012, 0.014]); ctx.strokeStyle = rgb(C.A.ink, 0.28); ctx.lineWidth = 0.006;
      line(ctx, D.demo); ctx.setLineDash([]);
      // key-pose tolerance boxes
      for (const k in tol) {
        const [w, h] = tol[k], p = P[k], on = reached.has(+k);
        ctx.fillStyle = on ? rgb(C.A.blue, 0.16) : rgb(C.A.orange, 0.10);
        ctx.fillRect(p[0] - w / 2, p[1] - h / 2, w, h);
        ctx.strokeStyle = on ? C.blue : C.orange; ctx.lineWidth = 0.007;
        if (!on) ctx.setLineDash([0.014, 0.01]);
        ctx.strokeRect(p[0] - w / 2, p[1] - h / 2, w, h); ctx.setLineDash([]);
        ctx.fillStyle = on ? C.blue : C.orange; dot(ctx, p[0], p[1], 0.009); ctx.fill();
      }
      // cube
      ctx.globalAlpha = cubeA;
      ctx.fillStyle = C.orange; ctx.fillRect(cubeAt[0] - 0.03, cubeAt[1] - 0.03, 0.06, 0.06);
      ctx.fillStyle = rgb([255, 255, 255], 0.35); ctx.fillRect(cubeAt[0] - 0.03, cubeAt[1] - 0.03, 0.06, 0.012);
      ctx.globalAlpha = 1;
      // arm IK (wrist sits above the fingertips)
      const W = [E[0], E[1] - 0.075];
      let dx = W[0] - base[0], dy = W[1] - base[1], d = Math.hypot(dx, dy);
      d = Math.min(d, L1 + L2 - 1e-3);
      const th = Math.atan2(dy, dx), al = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
      const e1 = [base[0] + L1 * Math.cos(th - al), base[1] + L1 * Math.sin(th - al)];
      const e2 = [base[0] + L1 * Math.cos(th + al), base[1] + L1 * Math.sin(th + al)];
      const El = e1[1] < e2[1] ? e1 : e2;
      // pedestal
      ctx.fillStyle = C.ink;
      ctx.beginPath(); ctx.moveTo(base[0] - 0.06, 0.78); ctx.lineTo(base[0] - 0.035, base[1]); ctx.lineTo(base[0] + 0.035, base[1]); ctx.lineTo(base[0] + 0.06, 0.78); ctx.fill();
      ctx.lineCap = 'round';
      ctx.strokeStyle = C.ink; ctx.lineWidth = 0.05; line(ctx, [base, El, W]);
      ctx.strokeStyle = C.blue; ctx.lineWidth = 0.022; line(ctx, [base, El, W]);
      [base, El].forEach(p => { ctx.fillStyle = C.bg; dot(ctx, p[0], p[1], 0.016); ctx.fill(); });
      // gripper
      const gx = 0.034 + 0.018 * grip;
      ctx.strokeStyle = C.ink; ctx.lineWidth = 0.016;
      line(ctx, [W, [W[0], W[1] + 0.03]]);
      line(ctx, [[W[0] - gx, W[1] + 0.03], [W[0] + gx, W[1] + 0.03]]);
      line(ctx, [[W[0] - gx, W[1] + 0.03], [W[0] - gx, E[1] + 0.012]]);
      line(ctx, [[W[0] + gx, W[1] + 0.03], [W[0] + gx, E[1] + 0.012]]);
      ctx.lineCap = 'butt';
    }
  };

  /* ---------- 2. M3CP: GP-belief Monte Carlo informative planning ---------- */
  const m3cp = {
    period: 10, still: 6.2,
    init() {
      const R = rng(7);
      const bumps = [[0.28, 0.30, 0.12, 1], [0.72, 0.62, 0.11, 0.95], [0.36, 0.78, 0.08, 0.7]];
      const f = (x, y) => bumps.reduce((s, b) => s + b[3] * Math.exp(-((x - b[0]) ** 2 + (y - b[1]) ** 2) / (2 * b[2] * b[2])), 0);
      const W = [[0.08, 0.92], [0.18, 0.58], [0.28, 0.31, 1], [0.52, 0.16], [0.70, 0.36], [0.72, 0.61, 1], [0.56, 0.84], [0.37, 0.78, 1], [0.14, 0.82]];
      // walk the route at constant speed, pausing at expensive-sensor stops
      const speed = 0.27, cheapDt = 0.32, path = [], obs = [], decisions = [];
      let t = 0, nextCheap = 0.1;
      path.push([0, W[0][0], W[0][1]]);
      for (let i = 1; i < W.length; i++) {
        const a = W[i - 1], b = W[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), dur = len / speed;
        for (let s = 0.02; s <= dur + 1e-9; s += 0.02) {
          const u = Math.min(s / dur, 1), x = lerp(a[0], b[0], u), y = lerp(a[1], b[1], u);
          if (t + s >= nextCheap) { obs.push({ t: t + s, x, y, v: f(x, y) + (R() - 0.5) * 0.25, c: 0.5, l: 0.14 }); nextCheap += cheapDt; }
          path.push([t + s, x, y]);
        }
        t += dur;
        if (b[2]) { obs.push({ t: t + 0.25, x: b[0], y: b[1], v: f(b[0], b[1]), c: 0.97, l: 0.1, big: 1 }); t += 0.6; path.push([t, b[0], b[1]]); nextCheap = t + 0.1; }
      }
      for (let k = 0; k * 0.7 < t; k++) {
        const r = rng(100 + k), ro = [];
        for (let j = 0; j < 6; j++) {
          let x = 0, y = 0, a = r() * Math.PI * 2; const pts = [[0, 0]];
          for (let s = 0; s < 4; s++) { a += (r() - 0.5) * 1.4; x += Math.cos(a) * 0.065; y += Math.sin(a) * 0.065; pts.push([x, y]); }
          ro.push(pts);
        }
        decisions.push(ro);
      }
      return { f, path, obs, decisions, end: t, N: 22 };
    },
    draw(ctx, t, D, C) {
      const { path, obs, N } = D, A = C.A;
      ctx.fillStyle = C.bg; ctx.fillRect(0, 0, 1, 1);
      const tt = Math.min(t, D.end);
      const seen = obs.filter(o => o.t <= tt);
      // GP-style belief: mean and variance shrink around observations
      const cs = 1 / N;
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const x = (i + 0.5) * cs, y = (j + 0.5) * cs;
        let v = 1, wsum = 0.25, msum = 0.25 * 0.15;
        for (const o of seen) {
          const k = Math.exp(-((x - o.x) ** 2 + (y - o.y) ** 2) / (2 * o.l * o.l)) * o.c;
          v *= 1 - k;
          const w = k / (1.05 - k); wsum += w; msum += w * o.v;
        }
        const m = clamp(msum / wsum, 0, 1);
        const col = m < 0.5 ? mixA(A.soft, A.blue, m * 2) : mixA(A.blue, A.orange, (m - 0.5) * 2);
        ctx.fillStyle = rgb(mixA(col, A.bg, clamp(v, 0, 1) * 0.9));
        ctx.fillRect(i * cs, j * cs, cs + 0.002, cs + 0.002);
      }
      // trail
      let k = 0; while (k < path.length - 1 && path[k + 1][0] <= tt) k++;
      const pos = [path[k][1], path[k][2]];
      ctx.strokeStyle = rgb(A.ink, 0.7); ctx.lineWidth = 0.008; ctx.lineJoin = 'round';
      line(ctx, path.slice(0, k + 1).filter((p, i) => i % 3 === 0 || i === k).map(p => [p[1], p[2]]));
      // cheap / expensive samples
      for (const o of seen) {
        if (o.big) {
          const age = tt - o.t;
          if (age < 0.8) { ctx.strokeStyle = rgb(A.orange, 1 - age / 0.8); ctx.lineWidth = 0.008; dot(ctx, o.x, o.y, 0.02 + age * 0.12); ctx.stroke(); }
          ctx.fillStyle = C.orange; ctx.strokeStyle = C.ink; ctx.lineWidth = 0.006;
          ctx.beginPath(); ctx.moveTo(o.x, o.y - 0.03); ctx.lineTo(o.x + 0.03, o.y); ctx.lineTo(o.x, o.y + 0.03); ctx.lineTo(o.x - 0.03, o.y); ctx.closePath(); ctx.fill(); ctx.stroke();
        } else {
          ctx.fillStyle = rgb(A.ink, 0.55); dot(ctx, o.x, o.y, 0.008); ctx.fill();
        }
      }
      // Monte Carlo rollouts from the current position
      if (t < D.end) {
        const ro = D.decisions[Math.min(D.decisions.length - 1, Math.floor(t / 0.7))];
        const fade = 1 - ((t / 0.7) % 1) * 0.6;
        ro.forEach((pts, j) => {
          ctx.strokeStyle = j === 0 ? rgb(A.orange, fade) : rgb(A.ink, 0.35 * fade);
          ctx.lineWidth = j === 0 ? 0.008 : 0.005;
          line(ctx, pts.map(p => [pos[0] + p[0], pos[1] + p[1]]));
        });
      }
      // robot
      ctx.fillStyle = C.bg; dot(ctx, pos[0], pos[1], 0.03); ctx.fill();
      ctx.fillStyle = C.ink; dot(ctx, pos[0], pos[1], 0.021); ctx.fill();
      // loop fade
      const fo = seg(t, D.end + 0.9, C ? D.end + 1.6 : 0);
      if (t > D.end + 0.9) { ctx.fillStyle = rgb(A.bg, fo); ctx.fillRect(0, 0, 1, 1); }
    }
  };
  m3cp.init = (function (orig) { return function () { const d = orig(); m3cp.period = d.end + 1.7; return d; }; })(m3cp.init);

  /* ---------- 3. CT -> perfusion map translation ---------- */
  const ct = {
    period: 6, still: 3.6, dark: true,
    init() {
      const R = 112, r = rng(11);
      // value noise
      const G = 14, grid = [];
      for (let i = 0; i <= G; i++) { grid.push([]); for (let j = 0; j <= G; j++) grid[i].push(r()); }
      const noise = (x, y) => {
        const gx = x * G, gy = y * G, i = Math.min(G - 1, Math.floor(gx)), j = Math.min(G - 1, Math.floor(gy)), u = gx - i, v = gy - j;
        const s = a => a * a * (3 - 2 * a);
        return lerp(lerp(grid[i][j], grid[i + 1][j], s(u)), lerp(grid[i][j + 1], grid[i + 1][j + 1], s(u)), s(v));
      };
      const H = 30, grid2 = [];
      for (let i = 0; i <= H; i++) { grid2.push([]); for (let j = 0; j <= H; j++) grid2[i].push(r()); }
      const noise2 = (x, y) => {
        const gx = x * H, gy = y * H, i = Math.min(H - 1, Math.floor(gx)), j = Math.min(H - 1, Math.floor(gy)), u = gx - i, v = gy - j;
        const s = a => a * a * (3 - 2 * a);
        return lerp(lerp(grid2[i][j], grid2[i + 1][j], s(u)), lerp(grid2[i][j + 1], grid2[i + 1][j + 1], s(u)), s(v));
      };
      const mk = () => { const c = document.createElement('canvas'); c.width = c.height = R; return c; };
      const a = mk(), b = mk(), ia = a.getContext('2d').createImageData(R, R), ib = b.getContext('2d').createImageData(R, R);
      const stops = [[0, [8, 18, 90]], [0.25, [23, 114, 208]], [0.5, [46, 190, 170]], [0.75, [250, 210, 60]], [1, [228, 64, 50]]];
      const cmap = v => { v = clamp(v, 0, 1); for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) return mixA(stops[i - 1][1], stops[i][1], (v - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0])); return stops[4][1]; };
      const lesion = [0.34, 0.42, 0.11];
      for (let py = 0; py < R; py++) for (let px = 0; px < R; px++) {
        const x = (px + 0.5) / R, y = (py + 0.5) / R;
        const ex = (x - 0.5) / 0.33, ey = (y - 0.53) / 0.41, e = Math.sqrt(ex * ex + ey * ey);
        const n = noise(x, y), n2 = noise2(x, y);
        const vent = Math.min(((x - 0.44) / 0.05) ** 2 + ((y - 0.5) / 0.13) ** 2, ((x - 0.56) / 0.05) ** 2 + ((y - 0.5) / 0.13) ** 2);
        let g = 0, p = -1;
        if (e < 1) {
          const cortex = e > 0.8 || Math.sin(n2 * 22 + e * 6) > 0.7;
          g = 0.42 + (cortex ? 0.045 : 0) + (n - 0.5) * 0.08 + (r() - 0.5) * 0.025;
          p = (cortex ? 0.78 : 0.42) + (n - 0.5) * 0.35;
          if (vent < 1) { g = 0.2 + (r() - 0.5) * 0.04; p = 0.02; }
          const dl = Math.hypot(x - lesion[0], y - lesion[1]) / lesion[2];
          if (dl < 1.3) { p = lerp(0.08 + n * 0.1, p, clamp((dl - 0.75) / 0.55, 0, 1)); g -= dl < 1 ? 0.015 : 0; }
        } else if (e < 1.09) {
          g = 0.9 + (r() - 0.5) * 0.08;
        }
        const o = (py * R + px) * 4, gv = clamp(g, 0, 1) * 255;
        ia.data[o] = ia.data[o + 1] = ia.data[o + 2] = gv; ia.data[o + 3] = 255;
        const pc = p >= 0 ? cmap(p) : e < 1.09 ? [gv * 0.35, gv * 0.35, gv * 0.35] : [0, 0, 0];
        ib.data[o] = pc[0]; ib.data[o + 1] = pc[1]; ib.data[o + 2] = pc[2]; ib.data[o + 3] = 255;
      }
      a.getContext('2d').putImageData(ia, 0, 0); b.getContext('2d').putImageData(ib, 0, 0);
      return { a, b, lesion };
    },
    draw(ctx, t, D, C) {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1, 1);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(D.a, 0, 0, 1, 1);
      const sx = ease(seg(t, 0.6, 2.6)), back = seg(t, 5.0, 5.8);
      if (sx > 0) {
        ctx.save(); ctx.globalAlpha = 1 - back;
        ctx.beginPath(); ctx.rect(0, 0, sx, 1); ctx.clip();
        ctx.drawImage(D.b, 0, 0, 1, 1); ctx.restore();
      }
      if (sx > 0 && sx < 1) {
        const g = ctx.createLinearGradient(sx - 0.06, 0, sx, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0.35)');
        ctx.fillStyle = g; ctx.fillRect(sx - 0.06, 0, 0.06, 1);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.008; line(ctx, [[sx, 0], [sx, 1]]);
      }
      const hl = seg(t, 2.8, 3.2) * (1 - seg(t, 4.6, 5.0));
      if (hl > 0) {
        const [lx, ly, lr] = D.lesion, pulse = 1 + 0.06 * Math.sin(t * 6);
        ctx.strokeStyle = rgb(C.A.orange, hl); ctx.lineWidth = 0.012; ctx.setLineDash([0.025, 0.018]);
        dot(ctx, lx, ly, lr * 1.25 * pulse); ctx.stroke(); ctx.setLineDash([]);
      }
    }
  };

  /* ---------- 4. Crazystack: auction-based multi-drone task allocation ---------- */
  const crazystack = {
    period: 11, still: 2.0,
    init() {
      const G = 9, block = new Set(['3,1', '3,2', '3,3', '3,4', '6,4', '6,5', '6,6', '6,7', '1,6', '2,6']);
      const free = (x, y) => x >= 0 && y >= 0 && x < G && y < G && !block.has(x + ',' + y);
      function astar(s, g) {
        const key = p => p[0] + ',' + p[1], open = [[s, 0, Math.abs(s[0] - g[0]) + Math.abs(s[1] - g[1])]], from = {}, cost = { [key(s)]: 0 };
        while (open.length) {
          open.sort((a, b) => a[2] - b[2]);
          const [c] = open.shift();
          if (c[0] === g[0] && c[1] === g[1]) { const p = [c]; let k = key(c); while (from[k]) { p.unshift(from[k]); k = key(from[k]); } return p; }
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const n = [c[0] + dx, c[1] + dy], nk = key(n), nc = cost[key(c)] + 1;
            if (!free(n[0], n[1]) || (nk in cost && cost[nk] <= nc)) continue;
            cost[nk] = nc; from[nk] = c; open.push([n, nc, nc + Math.abs(n[0] - g[0]) + Math.abs(n[1] - g[1])]);
          }
        }
        return [s];
      }
      const homes = [[0, 0], [8, 0], [4, 8]];
      const tasks = [[7, 4, 0.3], [1, 3, 1.3], [4, 2, 2.6], [8, 8, 4.0], [0, 8, 5.0]].map(([x, y, t]) => ({ c: [x, y], appear: t, auction: -1, winner: -1, bids: [], done: 99, from: [] }));
      const drones = homes.map(h => ({ p: h.slice(), path: null, i: 0, prog: 0, task: -1, hover: 0, home: h }));
      const dt = 1 / 30, T = 11, speed = 3, frames = [], queue = [];
      for (let f = 0; f * dt < T; f++) {
        const t = f * dt;
        tasks.forEach((k, ti) => { if (Math.abs(t - k.appear) < dt / 2) queue.push(ti); });
        for (let q = queue.length - 1; q >= 0; q--) {
          const k = tasks[queue[q]], idle = drones.map((d, i) => i).filter(i => !drones[i].path && drones[i].task < 0);
          if (!idle.length) continue;
          const cell = i => [Math.round(drones[i].p[0]), Math.round(drones[i].p[1])];
          k.bids = idle.map(i => ({ d: i, cost: astar(cell(i), k.c).length }));
          const w = k.bids.reduce((a, b) => (b.cost < a.cost ? b : a));
          k.winner = w.d; k.auction = t; k.from = idle.map(i => drones[i].p.slice());
          const d = drones[w.d]; d.path = astar(cell(w.d), k.c); d.i = 0; d.prog = 0; d.task = queue[q]; d.wait = 0.5;
          queue.splice(q, 1);
        }
        drones.forEach(d => {
          if (d.wait > 0) { d.wait -= dt; return; }
          if (!d.path && d.task < 0 && t > 8 && (d.p[0] !== d.home[0] || d.p[1] !== d.home[1])) { d.path = astar([Math.round(d.p[0]), Math.round(d.p[1])], d.home); d.i = 0; d.prog = 0; }
          if (d.path) {
            if (d.i >= d.path.length - 1) { d.path = null; if (d.task >= 0) d.hover = 0.5; }
            else {
              d.prog += speed * dt;
              while (d.prog >= 1 && d.i < d.path.length - 1) { d.prog -= 1; d.i++; }
              const a = d.path[d.i], b = d.path[Math.min(d.i + 1, d.path.length - 1)];
              d.p = d.i >= d.path.length - 1 ? a.slice() : [lerp(a[0], b[0], d.prog), lerp(a[1], b[1], d.prog)];
            }
          } else if (d.task >= 0) {
            d.hover -= dt;
            if (d.hover <= 0) { tasks[d.task].done = t; d.task = -1; }
          }
        });
        frames.push(drones.map(d => ({ x: d.p[0], y: d.p[1], path: d.path, i: d.i })));
      }
      return { G, block, tasks, frames, dt };
    },
    draw(ctx, t, D, C) {
      const { G, tasks, frames } = D, A = C.A, c = 0.9 / G, X = v => 0.05 + (v + 0.5) * c;
      ctx.fillStyle = C.bg; ctx.fillRect(0, 0, 1, 1);
      ctx.strokeStyle = C.soft; ctx.lineWidth = 0.004;
      for (let i = 0; i <= G; i++) { line(ctx, [[0.05 + i * c, 0.05], [0.05 + i * c, 0.95]]); line(ctx, [[0.05, 0.05 + i * c], [0.95, 0.05 + i * c]]); }
      ctx.fillStyle = C.muted;
      D.block.forEach(k => { const [x, y] = k.split(',').map(Number); ctx.fillRect(0.05 + x * c + 0.004, 0.05 + y * c + 0.004, c - 0.008, c - 0.008); });
      const F = frames[Math.min(frames.length - 1, Math.floor(t / D.dt))];
      // tasks + auctions
      tasks.forEach(k => {
        const tx = X(k.c[0]), ty = X(k.c[1]);
        if (t >= k.appear && t < k.done) {
          ctx.strokeStyle = C.orange; ctx.lineWidth = 0.01;
          dot(ctx, tx, ty, 0.026 + 0.006 * Math.sin(t * 7)); ctx.stroke();
          ctx.fillStyle = C.orange; dot(ctx, tx, ty, 0.011); ctx.fill();
        }
        if (k.done < 99 && t >= k.done && t < k.done + 0.5) {
          const u = (t - k.done) / 0.5; ctx.strokeStyle = rgb(A.blue, 1 - u); ctx.lineWidth = 0.01; dot(ctx, tx, ty, 0.03 + u * 0.06); ctx.stroke();
        }
        if (k.auction >= 0 && t >= k.auction && t < k.auction + 0.9) {
          const fa = 1 - seg(t, k.auction + 0.5, k.auction + 0.9);
          k.bids.forEach((b, j) => {
            const p = k.from[j], win = b.d === k.winner;
            ctx.strokeStyle = win ? rgb(A.orange, fa) : rgb(A.ink, 0.45 * fa); ctx.lineWidth = win ? 0.01 : 0.005;
            if (!win) ctx.setLineDash([0.015, 0.012]);
            line(ctx, [[X(p[0]), X(p[1])], [tx, ty]]); ctx.setLineDash([]);
          });
        }
      });
      // planned A* paths
      F.forEach(d => {
        if (!d.path) return;
        ctx.strokeStyle = rgb(A.blue, 0.75); ctx.lineWidth = 0.008; ctx.lineJoin = 'round';
        line(ctx, [[X(d.x), X(d.y)]].concat(d.path.slice(d.i + 1).map(p => [X(p[0]), X(p[1])])));
      });
      // quadrotors
      F.forEach((d, n) => {
        const x = X(d.x), y = X(d.y), s = 0.03;
        ctx.fillStyle = rgb(A.ink, 0.12); dot(ctx, x + 0.012, y + 0.016, 0.034); ctx.fill();
        ctx.strokeStyle = C.ink; ctx.lineWidth = 0.009;
        line(ctx, [[x - s, y - s], [x + s, y + s]]); line(ctx, [[x - s, y + s], [x + s, y - s]]);
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], r) => {
          const rx = x + a * s, ry = y + b * s;
          ctx.fillStyle = C.bg; dot(ctx, rx, ry, 0.017); ctx.fill();
          ctx.strokeStyle = C.blue; ctx.lineWidth = 0.006; ctx.stroke();
          const an = t * 40 + r + n;
          ctx.strokeStyle = rgb(A.ink, 0.6); ctx.lineWidth = 0.004;
          line(ctx, [[rx - Math.cos(an) * 0.013, ry - Math.sin(an) * 0.013], [rx + Math.cos(an) * 0.013, ry + Math.sin(an) * 0.013]]);
        });
        ctx.fillStyle = C.blue; ctx.fillRect(x - 0.011, y - 0.011, 0.022, 0.022);
      });
    }
  };

  /* ---------- 5. GEMstack: A* over car-like motions, replaying a recorded planner run ---------- */
  // Every search motion, in expansion order: [parent entry (1-based, 0 = start pose), x, y, heading].
  // Metres and radians, y up; the pose is the middle of the car's rear edge. Each motion is a 1 m arc.
  // Recorded offline from parking_route_planner.py (GEMstack `parking` branch) with a 2,000-expansion cap.
  const PARK = [
    [0,0.99,0.12,0.25],[0,1,0,0],[0,0.99,-0.12,-0.25],[1,1.92,0.49,0.5],[1,1.96,0.37,0.25],[4,2.73,1.07,0.75],[6,3.37,1.84,1],[1,1.98,0.25,0],
    [4,2.8,0.97,0.5],[6,3.46,1.75,0.75],[4,2.85,0.85,0.25],[6,3.54,1.66,0.5],[2,1.99,0.12,0.25],[10,4.19,2.44,0.75],[9,3.6,1.55,0.75],[5,2.89,0.74,0.5],
    [2,2,0,0],[10,4.27,2.34,0.5],[9,3.67,1.45,0.5],[2,1.99,-0.12,-0.25],[5,2.93,0.62,0.25],[12,4.34,2.24,0.75],[15,4.34,2.23,0.75],[9,3.72,1.33,0.25],
    [16,3.7,1.32,0.75],[3,1.98,-0.25,0],[5,2.95,0.49,0],[14,4.92,3.12,0.75],[13,2.92,0.49,0.5],[12,4.41,2.14,0.5],[11,3.77,1.22,0.5],[16,3.77,1.22,0.5],
    [8,2.97,0.37,0.25],[14,5,3.02,0.5],[13,2.96,0.37,0.25],[3,1.96,-0.37,-0.25],[19,4.48,2.03,0.75],[12,4.46,2.02,0.25],[25,4.43,2,0.75],
    [16,3.81,1.1,0.25],[22,5.08,2.92,0.75],[23,5.07,2.92,0.75],[29,3.73,1.07,0.75],[8,2.98,0.25,0],[19,4.55,1.93,0.5],[3,1.92,-0.49,-0.5],[25,4.5,1.9,0.5],
    [21,3.86,0.98,0.5],[8,2.97,0.12,-0.25],[11,3.84,0.98,0],[22,5.15,2.83,0.5],[29,3.8,0.97,0.5],[18,5.15,2.82,0.5],[37,5.12,2.8,1],[43,4.37,1.84,1],
    [31,4.58,1.8,0.75],[17,2.99,0.12,0.25],[19,4.6,1.81,0.25],[31,4.57,1.8,0.75],[0,-0.99,0.12,-0.25],[21,3.9,0.86,0.25],[30,5.22,2.72,0.75],
    [29,3.85,0.85,0.25],[43,4.46,1.75,0.75],[37,5.21,2.71,0.75],[18,5.2,2.7,0.25],[24,4.65,1.7,0.5],[39,5.16,2.68,0.75],[31,4.64,1.69,0.5],[17,3,0,0],
    [41,5.72,3.69,1],[42,5.71,3.68,1],[0,-1,0,0],[43,4.54,1.66,0.5],[33,3.9,0.74,0.5],[21,3.92,0.74,0],[17,2.99,-0.12,-0.25],[35,3.89,0.74,0.5],
    [55,5,2.6,0.75],[54,5.66,3.64,1],[30,5.29,2.62,0.5],[39,5.24,2.59,0.5],[56,5.22,2.57,1],[31,4.7,1.58,0.25],[59,5.21,2.56,1],[31,4.69,1.58,0.25],
    [48,4.67,1.57,0.75],[0,-0.99,-0.12,0.25],[26,2.97,-0.12,0.25],[3,0.06,0.24,-0.5],[52,4.61,1.55,0.75],[64,5.1,2.52,1],[27,3.94,0.62,0.25],
    [45,5.36,2.51,0.75],[35,3.93,0.62,0.25],[20,2.98,-0.25,0],[30,5.34,2.5,0.25],[47,5.31,2.49,0.75],[56,5.32,2.48,0.75],[59,5.31,2.48,0.75],
    [40,4.74,1.47,0.5],[48,4.73,1.46,0.5],[24,4.71,1.46,0],[62,5.86,3.49,1],[64,5.19,2.44,0.75],[88,-0.06,0.24,0.5],[52,4.67,1.45,0.5],[65,5.85,3.48,1],
    [3,0.02,0.12,-0.25],[2,0.01,0.12,-0.25],[68,5.8,3.45,1],[33,3.96,0.5,0],[106,0.75,0.82,0.75],[113,1.39,1.59,1],[45,5.43,2.4,0.5],[27,3.95,0.49,0],
    [38,5.39,2.39,0.5],[57,3.92,0.49,0.5],[83,5.76,3.41,1],[26,2.97,-0.37,-0.25],[47,5.38,2.38,0.5],[20,2.96,-0.37,-0.25],[85,5.75,3.41,1],
    [113,1.48,1.51,0.75],[73,-0.01,0.12,0.25],[88,-0.02,0.12,0.25],[79,5.64,3.37,1],[27,3.94,0.37,-0.25],[124,2.21,2.19,0.75],[106,0.82,0.72,0.5],
    [92,5.64,3.36,1],[40,4.78,1.35,0.25],[87,5.3,2.33,1],[64,5.27,2.34,0.5],[113,1.56,1.41,0.5],[91,5.24,2.32,1],[52,4.72,1.33,0.25],[75,4.71,1.32,0.75],
    [3,0,0,0],[78,4.7,1.32,0.75],[60,0,0,0],[124,2.29,2.09,0.5],[130,1.62,1.3,0.75],[106,0.87,0.61,0.25],[67,5.46,2.28,0.75],[1,0,0,0],[44,3.97,0.37,0.25],
    [45,5.48,2.29,0.25],[69,5.45,2.28,0.75],[57,3.96,0.37,0.25],[135,2.37,1.99,0.75],[47,5.43,2.27,0.25],[36,2.95,-0.5,0],[104,6.29,4.39,1.25],
    [20,2.92,-0.49,-0.5],[143,2.36,1.99,0.75],[108,6.28,4.38,1.25],[87,5.4,2.25,0.75],[74,5.34,2.24,0.75],[91,5.34,2.23,0.75],[111,6.23,4.35,1.25],
    [130,1.69,1.2,0.5],[61,4.83,1.23,0.5],[63,4.77,1.22,0.5],[40,4.8,1.23,0],[75,4.78,1.22,0.5],[125,0.92,0.49,0.5],[94,6,3.28,1],[78,4.76,1.22,0.5],
    [73,-0.01,-0.12,-0.25],[119,6.19,4.31,1.25],[126,0.91,0.49,0.5],[135,2.43,1.89,0.5],[98,5.95,3.25,1],[60,-0.02,-0.12,-0.25],[99,5.95,3.25,1],
    [123,6.18,4.31,1.25],[8,0.99,0.37,-0.25],[1,0.02,-0.12,0.25],[100,5.95,3.25,1],[2,0.01,-0.12,0.25],[58,5.53,2.18,0.5],[105,5.83,3.2,1],
    [151,3.17,2.58,0.5],[130,1.74,1.08,0.25],[69,5.52,2.17,0.5],[44,3.98,0.25,0],[79,5.81,3.19,0.5],[154,6.49,5.36,1.5],[142,3.17,2.57,0.5],
    [162,2.5,1.78,0.75],[167,1.73,1.07,0.75],[87,5.47,2.15,0.5],[89,3.9,0.24,0.5],[172,1.72,1.07,0.75],[157,6.48,5.36,1.5],[38,5.45,2.15,0],
    [133,5.84,3.17,1],[125,0.96,0.37,0.25],[192,2.37,1.84,1],[36,2.93,-0.62,-0.25],[74,5.41,2.14,0.5],[135,2.48,1.77,0.25],[136,5.78,3.16,1],
    [161,6.42,5.33,1.5],[195,2.35,1.84,1],[126,0.95,0.37,0.25],[1,0.06,-0.24,0.5],[20,1.06,0.24,-0.5],[44,3.97,0.12,-0.25],[51,6.08,3.19,0.25],
    [171,6.39,5.29,1.5],[61,4.87,1.11,0.25],[75,4.83,1.1,0.25],[177,6.38,5.28,1.5],[53,6.07,3.18,0.25],[192,2.46,1.75,0.75],[138,5.35,2.09,1],
    [63,4.82,1.1,0.25],[140,5.33,2.09,1],[195,2.45,1.75,0.75],[144,1.79,0.97,0.5],[60,-0.06,-0.24,-0.5],[167,1.8,0.97,0.5],[162,2.57,1.68,0.5],
    [172,1.78,0.97,0.5],[118,4.73,1.07,0.75],[154,6.61,5.33,1.25],[208,0.87,0.34,0.75],[189,6.56,6.36,1.5],[230,6.63,7.36,1.5],[229,1.51,1.11,1],
    [142,3.22,2.46,0.25],[157,6.6,5.33,1.25],[196,6.55,6.35,1.5],[235,6.62,7.35,1.5],[161,6.54,5.3,1.25],[205,6.49,6.33,1.5],[238,6.57,7.32,1.5],
    [232,2.15,1.88,0.75],[192,2.54,1.66,0.5],[67,5.58,2.06,0.25],[101,5.55,2.05,0.75],[195,2.52,1.66,0.5],[8,0.98,0.25,0],[229,1.6,1.02,0.75],
    [136,5.88,3.08,0.75],[58,5.57,2.06,0.25],[212,6.46,6.29,1.5],[249,6.53,7.28,1.5],[249,6.65,7.26,1.25],[171,6.51,5.26,1.25],[102,5.54,2.05,0.75],
    [126,0.97,0.25,0],[70,3.99,0.12,0.25],[215,6.45,6.28,1.5],[256,6.52,7.28,1.5],[256,6.64,7.26,1.25],[177,6.5,5.25,1.25],[246,2.24,1.79,1],
    [89,3.94,0.12,0.25],[46,1.11,0.1,-0.75],[179,0.95,0.24,0.5],[107,5.48,2.03,0.75],[173,3.31,2.37,0.5],[181,0.94,0.24,0.5],[208,0.94,0.24,0.5],
    [168,6.43,4.18,1.25],[74,5.46,2.02,0.25],[167,1.85,0.85,0.25],[174,6.38,4.15,1.25],[36,2.89,-0.74,-0.5],[174,6.38,4.15,1.25],[144,1.83,0.85,0.25],
    [138,5.44,2,0.75],[20,1.02,0.12,-0.25],[174,6.38,4.15,1.25],[162,2.62,1.56,0.25],[140,5.43,2,0.75],[246,2.33,1.71,0.75],[229,1.68,0.93,0.5],
    [17,1.01,0.12,-0.25],[189,6.68,6.34,1.25],[283,6.87,7.32,1.5],[222,2.6,1.55,0.75],[49,3.96,0,0],[93,4.87,0.98,0.5],[196,6.67,6.33,1.25],
    [288,6.87,7.31,1.5],[224,2.6,1.55,0.75],[183,6.26,4.1,1.25],[95,4.86,0.98,0.5],[205,6.62,6.31,1.25],[293,6.81,7.28,1.5],[61,4.89,0.99,0],
    [226,2.59,1.55,0.75],[217,3.27,2.34,0.5],[50,4.84,0.98,0],[221,3.26,2.34,0.5],[218,5.78,2.99,1.25],[212,6.58,6.27,1.25],[301,6.77,7.24,1.5],
    [118,4.8,0.97,0.5],[220,5.76,2.99,1.25],[215,6.57,6.26,1.25],[305,6.76,7.24,1.5],[240,2.96,2.46,0.5],[257,6.59,8.28,1.5]
  ];
  const PARK_PATH = [1, 5, 16, 32, 59, 85, 123, 177, 215, 256, 257, 308];
  const parking = {
    period: 8, still: 4.7,
    init() {
      const poses = [[0, 0, 0]].concat(PARK.map(m => m.slice(1)));
      // rebuild each 1 m arc from its end poses; negative distance means reverse
      const arc = (a, b, n) => {
        const mid = (a[2] + b[2]) / 2, dir = (b[0] - a[0]) * Math.cos(mid) + (b[1] - a[1]) * Math.sin(mid) < 0 ? -1 : 1;
        const pts = [a.slice()];
        for (let i = 1; i <= n; i++) {
          const h = a[2] + (b[2] - a[2]) * (i - 0.5) / n, l = pts[i - 1];
          pts.push([l[0] + dir * Math.cos(h) / n, l[1] + dir * Math.sin(h) / n, a[2] + (b[2] - a[2]) * i / n]);
        }
        pts[n] = b.slice();
        return { pts, dir };
      };
      const tree = PARK.map(m => arc(poses[m[0]], m.slice(1), 5));
      const path = [poses[0]];
      let prev = poses[0];
      PARK_PATH.forEach(i => { path.push(...arc(prev, poses[i], 20).pts.slice(1)); prev = poses[i]; });
      return { tree, path };
    },
    draw(ctx, t, D, C) {
      const A = C.A, K = 1 / 13.8, X = x => (x + 2.3) * K, Y = y => 1 - (y + 2) * K;
      const to = p => [X(p[0]), Y(p[1])];
      const box = (x, y, h, x0, x1, w, draw) => { // body frame: x forward, in metres
        ctx.save(); ctx.translate(X(x), Y(y)); ctx.rotate(-h); ctx.scale(K, K); draw(x0, -w / 2, x1 - x0, w); ctx.restore();
      };
      ctx.fillStyle = C.bg; ctx.fillRect(0, 0, 1, 1);
      // parked trucks, 6 x 2.5 m
      [4.25, 9.75].forEach(x => box(x, 8, Math.PI / 2, -3, 3, 2.5, (a, b, w, h) => {
        ctx.fillStyle = C.muted; ctx.beginPath(); ctx.roundRect(a, b, w, h, 0.3); ctx.fill();
        ctx.fillStyle = C.soft; ctx.fillRect(a + 0.3, b + 0.3, 3.1, h - 0.6);
        ctx.fillStyle = rgb(A.ink, 0.35); ctx.fillRect(1.5, b + 0.35, 0.55, h - 0.7);
      }));
      // goal region: within 0.5 m of (7, 8)
      ctx.strokeStyle = C.orange; ctx.lineWidth = 0.008; ctx.setLineDash([0.014, 0.01]);
      dot(ctx, X(7), Y(8), 0.5 * K); ctx.stroke(); ctx.setLineDash([]);
      // search, in the order the planner expanded it
      const n = Math.floor(seg(t, 0.2, 2.9) * D.tree.length), dim = 0.6 - 0.42 * seg(t, 2.9, 3.4);
      ctx.lineWidth = 0.005;
      for (let i = 0; i < n; i++) {
        const m = D.tree[i];
        ctx.strokeStyle = rgb(m.dir > 0 ? A.blue : A.orange, dim); line(ctx, m.pts.map(to));
      }
      // path found
      const k = Math.floor(seg(t, 2.9, 3.5) * (D.path.length - 1));
      if (k > 0) { ctx.strokeStyle = C.orange; ctx.lineWidth = 0.013; ctx.lineJoin = 'round'; line(ctx, D.path.slice(0, k + 1).map(to)); }
      // the car, 3.2 x 1.7 m
      const c = D.path[Math.round(seg(t, 3.7, 6.5) * (D.path.length - 1))];
      box(c[0], c[1], c[2], 0, 3.2, 1.7, (a, b, w, h) => {
        ctx.fillStyle = C.ink;
        [0.6, 2.55].forEach(x => { ctx.fillRect(x - 0.3, b - 0.1, 0.6, h + 0.2); });
        ctx.fillStyle = C.blue; ctx.beginPath(); ctx.roundRect(a, b, w, h, 0.4); ctx.fill();
        ctx.fillStyle = rgb([255, 255, 255], 0.6); ctx.beginPath(); ctx.roundRect(1.9, b + 0.22, 0.5, h - 0.44, 0.12); ctx.fill();
        ctx.fillStyle = rgb([255, 255, 255], 0.3); ctx.fillRect(0.55, b + 0.28, 1.1, h - 0.56);
      });
      const fade = Math.max(seg(t, 7.5, 8), 1 - seg(t, 0, 0.2));
      if (fade > 0) { ctx.fillStyle = rgb(A.bg, fade); ctx.fillRect(0, 0, 1, 1); }
    }
  };

  /* ---------- 6. POMCP tree search with double progressive widening ---------- */
  const pomcp = {
    period: 8, still: 5.0,
    init() {
      const r = rng(3), nodes = [{ id: 0, kind: 'b', parent: -1, kids: [], depth: 0, q: 0 }], iters = [];
      const N = new Map([[0, 0]]), Q = new Map();
      const add = (kind, parent) => { const n = { id: nodes.length, kind, parent, kids: [], depth: nodes[parent].depth + 1, q: r() }; nodes.push(n); nodes[parent].kids.push(n.id); N.set(n.id, 0); Q.set(n.id, 0); return n; };
      for (let it = 0; it < 70; it++) {
        let n = nodes[0]; const p = [0]; let created = -1;
        while (n.depth < 5) {
          const Nn = N.get(n.id);
          if (n.kind === 'b') {
            if (n.kids.length < Math.ceil(1.2 * (Nn + 1) ** 0.5)) { n = add('a', n.id); p.push(n.id); created = n.id; break; }
            n = nodes[n.kids.reduce((b, k) => { const s = Q.get(k) + 0.6 * Math.sqrt(Math.log(Nn + 1) / (N.get(k) + 1)); return s > b[0] ? [s, k] : b; }, [-1e9, n.kids[0]])[1]];
          } else {
            if (n.kids.length < Math.ceil(0.8 * (Nn + 1) ** 0.4)) { n = add('b', n.id); p.push(n.id); created = n.id; break; }
            n = nodes[n.kids[Math.floor(r() * n.kids.length)]];
          }
          p.push(n.id);
        }
        const ret = p.reduce((s, id) => s + (nodes[id].kind === 'a' ? nodes[id].q : 0), 0) / Math.max(1, p.length / 2) + (r() - 0.5) * 0.2;
        p.forEach(id => { const k = N.get(id) + 1; N.set(id, k); if (Q.has(id)) Q.set(id, Q.get(id) + (ret - Q.get(id)) / k); });
        iters.push({ p, created });
      }
      // layout: leaves evenly spaced, parents centred over children
      let leaf = 0; const leaves = nodes.filter(n => !n.kids.length).length;
      (function place(n) {
        if (!n.kids.length) { n.x = 0.06 + 0.88 * (leaf++ + 0.5) / leaves; }
        else { n.kids.forEach(k => place(nodes[k])); n.x = n.kids.reduce((s, k) => s + nodes[k].x, 0) / n.kids.length; }
        n.y = 0.13 + n.depth * 0.148;
      })(nodes[0]);
      // best line after search: most-visited child at every level
      const Nf = new Map(); iters.forEach(it => it.p.forEach(id => Nf.set(id, (Nf.get(id) || 0) + 1)));
      const best = [0]; let b = nodes[0];
      while (b.kids.length) { b = nodes[b.kids.reduce((x, k) => ((Nf.get(k) || 0) > (Nf.get(x) || 0) ? k : x))]; best.push(b.id); }
      const born = new Map([[0, -1]]); iters.forEach((it, i) => { if (it.created >= 0) born.set(it.created, i); });
      return { nodes, iters, best, born };
    },
    draw(ctx, t, D, C) {
      const A = C.A, { nodes, iters } = D;
      ctx.fillStyle = C.bg; ctx.fillRect(0, 0, 1, 1);
      const k = Math.floor(seg(t, 0.2, 6.2) * iters.length), N = new Map();
      for (let i = 0; i < k; i++) iters[i].p.forEach(id => N.set(id, (N.get(id) || 0) + 1));
      const root = Math.max(1, N.get(0) || 1), alive = n => n.id === 0 || (D.born.get(n.id) < k);
      const fade = 1 - seg(t, 7.4, 8);
      ctx.globalAlpha = fade;
      // edges
      ctx.lineCap = 'round';
      nodes.forEach(n => {
        if (!alive(n) || n.parent < 0) return;
        const p = nodes[n.parent];
        ctx.strokeStyle = rgb(A.ink, 0.35); ctx.lineWidth = 0.003 + 0.016 * Math.sqrt((N.get(n.id) || 0) / root);
        line(ctx, [[p.x, p.y], [n.x, n.y]]);
      });
      const hold = t > 6.3;
      const hi = hold ? D.best : (k > 0 ? iters[k - 1].p : []);
      ctx.strokeStyle = hold ? C.blue : C.orange; ctx.lineWidth = 0.011;
      line(ctx, hi.filter(id => alive(nodes[id])).map(id => [nodes[id].x, nodes[id].y]));
      // rollout below the newest node
      if (!hold && k > 0 && iters[k - 1].created >= 0) {
        const n = nodes[iters[k - 1].created], r = rng(k);
        const pts = [[n.x, n.y]]; for (let j = 1; j < 5; j++) pts.push([n.x + (r() - 0.5) * 0.05 * j, n.y + j * 0.035]);
        ctx.setLineDash([0.012, 0.01]); ctx.strokeStyle = rgb(A.orange, 0.8); ctx.lineWidth = 0.006; line(ctx, pts); ctx.setLineDash([]);
      }
      ctx.lineCap = 'butt';
      // nodes
      nodes.forEach(n => {
        if (!alive(n) || n.id === 0) return;
        const s = 0.008 + 0.014 * Math.sqrt((N.get(n.id) || 0) / root);
        if (n.kind === 'a') { ctx.fillStyle = C.blue; ctx.fillRect(n.x - s, n.y - s, 2 * s, 2 * s); }
        else { ctx.fillStyle = C.bg; dot(ctx, n.x, n.y, s); ctx.fill(); ctx.strokeStyle = C.ink; ctx.lineWidth = 0.006; ctx.stroke(); }
      });
      // root belief as a particle cloud
      const r0 = nodes[0], pr = rng(9);
      ctx.fillStyle = C.bg; dot(ctx, r0.x, r0.y, 0.06); ctx.fill();
      ctx.strokeStyle = C.ink; ctx.lineWidth = 0.007; ctx.stroke();
      for (let i = 0; i < 18; i++) {
        const a = pr() * Math.PI * 2, rr = Math.sqrt(pr()) * 0.045;
        const jx = Math.cos(a + t * 0.8) * rr, jy = Math.sin(a + t * 0.8) * rr * 0.9;
        ctx.fillStyle = i % 4 ? C.ink : C.orange; dot(ctx, r0.x + jx, r0.y + jy, 0.0065); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  };

  /* ---------- runner ---------- */
  const VIZ = { keypose, m3cp, ct, crazystack, parking, pomcp };
  const reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const live = [];

  function mount(cv) {
    const v = VIZ[cv.dataset.viz];
    if (!v || cv._viz) return;
    const ctx = cv.getContext('2d');
    const st = { cv, v, ctx, data: v.init(), C: null, k: 1, on: true, hover: false, t0: performance.now(), tp: v.still, n: 0 };
    cv._viz = st;
    if (!cv.getAttribute('role')) { cv.setAttribute('role', 'img'); }
    function size() {
      const r = cv.getBoundingClientRect(), S = Math.max(1, r.width), dpr = Math.min(window.devicePixelRatio || 1, 3);
      cv.width = Math.round(S * dpr); cv.height = Math.round(S * dpr); st.k = cv.width; st.C = colors(cv);
      paint(st.tp);
    }
    function paint(t) {
      st.tp = t;
      if (!st.C || st.n++ % 45 === 0) st.C = colors(cv);
      ctx.setTransform(st.k, 0, 0, st.k, 0, 0);
      try { v.draw(ctx, t, st.data, st.C); } catch (e) { /* keep other thumbnails alive */ console.error(e); }
    }
    st.size = size; st.paint = paint;
    const hoverOnly = cv.dataset.play === 'hover';
    if (hoverOnly) {
      const host = cv.closest('tr, li, .row, article') || cv;
      host.addEventListener('mouseenter', () => { st.hover = true; st.t0 = performance.now() - (st.tp * 1000); });
      host.addEventListener('mouseleave', () => { st.hover = false; });
    }
    st.animating = () => st.on && !reduce.matches && (!hoverOnly || st.hover);
    const ro = new ResizeObserver(size); ro.observe(cv);
    if ('IntersectionObserver' in window) { const io = new IntersectionObserver(es => { st.on = es[0].isIntersecting; }); io.observe(cv); }
    live.push(st);
    size();
  }
  function loop(now) {
    for (const st of live) if (st.animating()) st.paint(Math.max(0, (now - st.t0) / 1000) % st.v.period);
    requestAnimationFrame(loop);
  }
  function start() {
    document.querySelectorAll('canvas[data-viz]').forEach(mount);
    requestAnimationFrame(loop);
    const recolor = () => live.forEach(st => { st.C = colors(st.cv); st.paint(st.tp); });
    if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);
    new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  }
  window.ProjectViz = { mount, kinds: Object.keys(VIZ), draw(ctx, kind, t, size) { const v = VIZ[kind], d = v.init(), C = colors(ctx.canvas); ctx.setTransform(size, 0, 0, size, 0, 0); v.draw(ctx, t, d, C); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
