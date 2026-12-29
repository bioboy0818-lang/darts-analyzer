// 純計算：從離手後的畫面找出飛行中的鏢，算出飛行路線、鏢身方向，判讀前旋、後旋。
// 輸入的畫面一律是「往左飛」（往右丟的影片由 app.js 先左右翻轉），座標是縮小後畫面的像素。S＝每公尺幾像素
const Flight = (() => {
  const RAD = Math.PI / 180, COM = 0.07; // 鏢翼中心到重心約 7 公分
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
  const ev = (c, t) => c.reduce((s, k, i) => s + k * t ** i, 0);
  // 加權最小平方多項式
  function lsq(ts, vs, ws, deg) {
    const n = deg + 1, M = Array.from({ length: n }, () => new Float64Array(n + 1));
    for (let i = 0; i < ts.length; i++) { const w = ws ? ws[i] : 1; for (let r = 0; r < n; r++) { for (let c = 0; c < n; c++) M[r][c] += w * ts[i] ** (r + c); M[r][n] += w * vs[i] * ts[i] ** r; } }
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;[M[i], M[p]] = [M[p], M[i]];
      for (let r = 0; r < n; r++) if (r !== i) { const k = M[r][i] / (M[i][i] || 1e-12); for (let c = i; c <= n; c++) M[r][c] -= k * M[i][c]; }
    }
    return M.map((r, i) => r[n] / (r[i] || 1e-12));
  }
  // 不受少數錯點影響的版本
  function robust(ts, vs, deg, tol) { let w = null, c; for (let i = 0; i < 10; i++) { c = lsq(ts, vs, w, deg); w = vs.map((v, j) => 1 / (1 + ((v - ev(c, ts[j])) / tol) ** 2)); } return c; }

  // 一鏢的追蹤器。vExp＝預估每張取樣移動幾像素
  function create(W, H, S, vExp) {
    let bg = null; const diffs = [], times = [], cands = [], N = W * H, stack = new Int32Array(N);
    // 背景：離手前幾張畫面，每個像素取中位數
    function background(list) {
      const n = list.length, a = new Uint8Array(n); bg = new Uint8Array(N * 3);
      for (let p = 0, q = 0; p < N * 4; p += 4) for (let c = 0; c < 3; c++, q++) {
        for (let k = 0; k < n; k++) { const v = list[k][p + c]; let j = k - 1; while (j >= 0 && a[j] > v) { a[j + 1] = a[j]; j--; } a[j + 1] = v; }
        bg[q] = a[n >> 1];
      }
    }
    // 加入一張畫面：記下和背景差多少，再找出一塊一塊的小東西
    function add(t, d) {
      const m = new Uint8Array(N), mask = new Uint8Array(N), out = [];
      for (let i = 0, p = 0, q = 0; i < N; i++, p += 4, q += 3) { const v = Math.max(Math.abs(d[p] - bg[q]), Math.abs(d[p + 1] - bg[q + 1]), Math.abs(d[p + 2] - bg[q + 2])); m[i] = v; if (v > 28) mask[i] = 1; }
      const big = 0.0135 * S * S, mw = 0.46 * S, mh = 0.3 * S;
      for (let i = 0; i < N; i++) if (mask[i] === 1) {
        let top = 0, n = 0, sx = 0, sy = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; stack[top++] = i; mask[i] = 2;
        while (top) {
          const q = stack[--top], x = q % W, y = (q / W) | 0; n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          for (let Y = Math.max(0, y - 2); Y <= Math.min(H - 1, y + 2); Y++) for (let X = Math.max(0, x - 2); X <= Math.min(W - 1, x + 2); X++) { const z = Y * W + X; if (mask[z] === 1) { mask[z] = 2; stack[top++] = z; } }
        }
        if (n >= 8 && n < big && x1 - x0 < mw && y1 - y0 < mh) out.push({ n, x: sx / n, y: sy / n });
      }
      out.sort((a, b) => b.n - a.n); diffs.push(m); times.push(t); cands.push(out.slice(0, 90)); return out.length;
    }
    // 一張一張接下去：順著目前的速度預測下一個位置，挑最近的候選
    function follow() {
      const n = cands.length, lo = 0.28 * vExp, hi = 3.5 * vExp; let best = null;
      for (let s = 0; s < n - 6; s++) for (const p of cands[s]) for (let g = 1; g <= 2; g++) for (const q of cands[s + g] || []) {
        let vx = (q.x - p.x) / g, vy = (q.y - p.y) / g; if (-vx < lo || -vx > hi || Math.abs(vy) > -vx * 0.8) continue;
        const tr = [[s, p], [s + g, q]]; let miss = 0, cost = 0;
        for (let t = s + g + 1; t < n && miss < 4; t++) {
          const l = tr[tr.length - 1]; let px, py;
          if (tr.length < 5) { px = l[1].x + vx * (t - l[0]); py = l[1].y + vy * (t - l[0]); }
          else { const r = tr.slice(-7), ts = r.map(e => e[0] - t), a = lsq(ts, r.map(e => e[1].x), null, 1), b = lsq(ts, r.map(e => e[1].y), null, 1); px = a[0]; py = b[0]; vx = a[1]; vy = b[1]; }
          if (-vx < lo * 0.7) break;
          let b = null, bd = Math.max(0.016 * S, -vx * 0.62); for (const c of cands[t]) { const d = Math.hypot(c.x - px, (c.y - py) * 1.5) - Math.min(3, c.n / 100); if (d < bd) { bd = d; b = c; } }
          if (b) { tr.push([t, b]); cost += Math.max(0, bd); miss = 0; } else miss++;
        }
        const len = tr.length, far = tr[0][1].x - tr[len - 1][1].x, sc = len - cost / len * 0.4;
        if (len > 6 && far > 0.3 * S && (!best || sc > best.sc)) best = { sc, tr };
      }
      return best;
    }
    // 某一張畫面裡，在預測位置附近找鏢翼中心，再往前掃描鏢身的方向
    const box = Math.max(3, Math.round(0.0186 * S)), r0 = 0.03 * S, r1 = 0.138 * S;
    function pose(k, cx, cy, g0, spread) {
      const m = diffs[k], at = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || x >= W || y < 0 || y >= H) return 0; const v = m[y * W + x]; return v > 97 ? 90 : v > 7 ? v - 7 : 0; };
      const gx = cx + COM * S * Math.cos(g0 * RAD), gy = cy + COM * S * Math.sin(g0 * RAD), R = 0.093 * S, sd = 2 * (0.081 * S) ** 2; let top = 0, bx = 0, by = 0;
      for (let y = gy - R; y <= gy + R; y += 3) for (let x = gx - R; x <= gx + R; x += 3) { let v = 0; for (let dy = -box; dy <= box; dy += 2) for (let dx = -box; dx <= box; dx += 2) v += at(x + dx, y + dy); v *= Math.exp(-((x - gx) ** 2 + (y - gy) ** 2) / sd); if (v > top) { top = v; bx = x; by = y; } }
      if (top < 4 * (box + 1) ** 2) return null;
      for (let i = 0; i < 2; i++) { let sx = 0, sy = 0, sw = 0; for (let y = by - box; y <= by + box; y++) for (let x = bx - box; x <= bx + box; x++) { const v = at(x, y); sx += v * x; sy += v * y; sw += v; } if (!sw) return null; bx = sx / sw; by = sy / sw; }
      let hi = -1, g = 0, raw = 0, sum = 0, cnt = 0;
      for (let a = -84; a <= 84; a += 2) {
        const c = Math.cos(a * RAD), s = Math.sin(a * RAD); let v = 0, n = 0; for (let r = r0; r < r1; r++) { const px = bx - r * c, py = by - r * s; v += Math.sqrt(Math.max(at(px, py), at(px + s, py - c), at(px - s, py + c))); n++; }
        v /= n; sum += v; cnt++; const u = v * Math.exp(-((a - g0) ** 2) / 2 / spread ** 2); if (u > hi) { hi = u; g = a; raw = v; }
      }
      return { k, t: times[k], g, conf: raw / (sum / cnt + 0.3), x: bx - COM * S * Math.cos(g * RAD), y: by - COM * S * Math.sin(g * RAD) };
    }
    // 整理出一條乾淨的飛行：先用接出來的路線，再沿拋物線往前、往後補找
    function solve(tRel, tMin) {
      const n = times.length, b = n > 8 && follow(); if (!b) return { ok: false, why: 'none' };
      const P = new Map(); for (const [k, q] of b.tr) { const o = pose(k, q.x, q.y, 0, 400) || null; if (o && o.conf > 1.8 && Math.hypot(o.x - q.x, o.y - q.y) < 0.16 * S) P.set(k, o); }
      if (P.size < 6) return { ok: false, why: 'few' };
      const T = () => [...P.values()].sort((u, w) => u.k - w.k), tol = 0.006 * S;
      const fit = () => { const a = T(), ts = a.map(o => o.k), wide = ts[ts.length - 1] - ts[0] > 10; return { a, x: robust(ts, a.map(o => o.x), wide ? 2 : 1, tol), y: robust(ts, a.map(o => o.y), 2, tol) }; };
      const near = k => { const a = T().sort((u, w) => Math.abs(u.k - k) - Math.abs(w.k - k)).slice(0, 5); return median(a.map(o => o.g)); };
      let f = fit(); for (const o of f.a) if (Math.hypot(o.x - ev(f.x, o.k), o.y - ev(f.y, o.k)) > 0.02 * S) P.delete(o.k); if (P.size < 6) return { ok: false, why: 'few' };
      const first = Math.max(0, times.findIndex(t => t >= tMin));
      for (const dir of [1, -1]) {
        let k = dir > 0 ? Math.max(...P.keys()) : Math.min(...P.keys()), miss = 0;
        for (k += dir; k < n && k >= first && miss < 7; k += dir) {
          f = fit(); const cx = ev(f.x, k), cy = ev(f.y, k); if (cx < 0.04 * S || cy < 2 || cy > H - 2) break;
          const o = pose(k, cx, cy, near(k), 28); if (o && o.conf > 1.5 && Math.hypot(o.x - cx, o.y - cy) < 0.04 * S) { P.set(k, o); miss = 0; } else miss++;
        }
      }
      for (let r = 0; r < 2; r++) { f = fit(); const ks = [...P.keys()], a = Math.max(first, Math.min(...ks)), z = Math.max(...ks); for (let k = a; k <= z; k++) { const cx = ev(f.x, k), cy = ev(f.y, k), o = pose(k, cx, cy, near(k), 28); if (o && o.conf > 1.5 && Math.hypot(o.x - cx, o.y - cy) < 0.022 * S) P.set(k, o); else P.delete(k); } for (const k of ks) if (k < a) P.delete(k); if (P.size < 8) return { ok: false, why: 'few' }; }
      // 改用時間當橫軸，每一鏢才能互相比較
      const a = T(), ts = a.map(o => o.t - tRel), fx = robust(ts, a.map(o => o.x), 2, tol), fy = robust(ts, a.map(o => o.y), 2, tol), err = median(a.map((o, i) => Math.hypot(o.x - ev(fx, ts[i]), o.y - ev(fy, ts[i]))));
      const dir = t => Math.atan2(-(fy[1] + 2 * fy[2] * t), -(fx[1] + 2 * fx[2] * t)) / RAD, sm = a.map((o, i) => median(a.slice(Math.max(0, i - 2), i + 3).map(q => q.g)));
      const pts = a.map((o, i) => ({ t: o.t, dt: ts[i], x: o.x, y: o.y, g: sm[i], path: dir(ts[i]), rel: sm[i] - dir(ts[i]) }));
      if (a[0].x - a[a.length - 1].x < 0.35 * S || err > 0.02 * S) return { ok: false, why: 'few' };
      if (pts.some(p => Math.abs(p.rel) > 90)) return { ok: false, why: 'few' }; // 鏢不會倒著飛：夾角超過 90° 是追蹤壞掉（例如飛到一半影片才變成慢動作），不要給錯的數字
      return { ok: true, pts, fx, fy, err, launch: dir(0), n: pts.length };
    }
    return { background, add, follow, solve, size: () => times.length, cands };
  }

  // 判讀前旋、後旋、順向。rel 是鏢身和飛行方向的夾角（負＝鏢頭低），path 是飛行方向往上幾度
  // 很順的鏢，鏢身會跟著路線由上轉下，但只轉約一半，所以理想的鏢頭角度約是 path 的一半；off＝和理想差幾度
  // 量過的 23 鏢：順向都在 -6°～+8° 之內，前旋和後旋都超過 11°
  //   前旋：鏢頭先低，之後翹過頭。離手後最低約 -45° 以下算前旋，比較輕的算輕微前旋
  //   後旋：鏢頭先高，之後壓下
  const OFF = 9.5, HEAVY = -45;
  function classify(fl) {
    const p = fl.pts, r = p.map(q => q.rel), off = p.map(q => q.rel + 0.5 * q.path), n = r.length, asc = a => [...a].sort((x, y) => x - y), so = asc(off), lo = so[1], hi = so[n - 2]; // 取第二極端的值，不受單格誤差影響
    // 有沒有看到離手後的前段（整段飛行的前四分之一，至少兩點）
    const X = v => Math.abs(ev(fl.fx, v) - ev(fl.fx, 0)), all = X(p[n - 1].dt) || 1, early = p.filter(q => X(q.dt) / all < 0.27).length >= Math.max(2, n * 0.06);
    const start = median(off.slice(0, Math.max(2, Math.round(n * 0.1)))), first = off.findIndex((v, i) => Math.abs(v) >= OFF && (i === n - 1 || off[i + 1] * v > 0 && Math.abs(off[i + 1]) >= OFF * 0.6)), half = asc(r.slice(0, Math.max(3, Math.ceil(n / 2)))), down = half[1], up = half[half.length - 2];
    let kind;
    if (hi < OFF && lo > -OFF) kind = early ? 'straight' : 'straight?';
    else if (first < 0) kind = 'unsure';
    else if (off[first] < 0) kind = start >= 5 ? 'back' : 'front';
    else if (start < OFF * 0.8) kind = 'front'; // 一開始不高、後來才翹起：前段的低頭沒看到，或已經翹過頭
    else kind = early ? 'back' : hi - start >= 8 ? 'front' : 'unsure';
    if (kind === 'front') kind = down <= HEAVY ? 'front' : early ? 'front-' : 'front?';
    const front = kind.startsWith('front'), late = asc(r.slice(Math.floor(n * 0.3))), sr = asc(r);
    return { kind, start: Math.round(front ? Math.min(0, down) : kind === 'back' ? Math.max(0, up) : start), end: Math.round(front ? Math.max(0, late[late.length - 2]) : r[n - 1]), max: Math.round(Math.max(-sr[1], sr[n - 2])), off: [Math.round(lo), Math.round(hi)], early };
  }
  return { create, classify, ev, clamp, median, COM };
})();
