// 純計算：從骨架座標找出每一鏢、三個時間點、角度與評語。座標單位都是影片像素。
const Darts = (() => {
  const ARM = { R: [12, 14, 16], L: [11, 13, 15] };
  const tr = (s, ...a) => typeof T === 'function' ? T(s, ...a) : s.replace(/\{(\d)\}/g, (_, i) => a[i] ?? ''); // 沒有載入語言檔時（離線檢查）用中文
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
  function angle(s, e, w) {
    const a = Math.atan2(s.y - e.y, s.x - e.x), b = Math.atan2(w.y - e.y, w.x - e.x);
    let d = Math.abs(a - b) * 180 / Math.PI; return d > 180 ? 360 - d : d;
  }
  const mix = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }); // a 到 b 之間的第幾成
  const armAngle = (p, side) => angle(...ARM[side].map(i => p[i]));
  function raised(p, side) {
    const [s, , w] = ARM[side].map(i => p[i]);
    const hip = { x: (p[23].x + p[24].x) / 2, y: (p[23].y + p[24].y) / 2 };
    return w.y < s.y + 0.35 * dist(s, hip);
  }
  // 粗略掃描：手肘從彎（<90°）快速變直（>130°），而且手舉在肩膀附近。hand：指定用哪隻手（使用者改慣用手時）
  // 骨架整副抓錯的那一格，手肘角度是亂的，常被當成手伸直，一鏢就會算成兩鏢。手肘或手腕看不清楚的取樣，當作沒有那一張（blur 是最彎之後有幾張看不清楚，時間跟著放寬，最多兩張）
  const CLEAR = 0.45;
  function findThrows(samples, step, hand) {
    const run = (side, gate) => {
      const [S, E, W] = ARM[side], sure = s => s.p && s.p[E].v > gate && s.p[W].v > gate, all = samples.filter(s => s.p), rod = [[S, E], [E, W]], len = rod.map(([a, b]) => median(all.filter(sure).map(s => dist(s.p[a], s.p[b])))), ev = []; let low = -1, blur = 0;
      // 深色袖子配深色背景，手伸直時手肘的可信度會掉到 0.2，但位置是對的。這隻手大多時候都清楚，而且和前或後一張差不多、手臂長度也正常，就照樣用。骨架抓錯時會亂跳，不會前後一致
      const most = median(all.map(s => Math.min(s.p[E].v, s.p[W].v))) > CLEAR, near = (p, q) => q && [S, E, W].every(k => dist(p[k], q[k]) < 0.35 * len[1]), firm = (s, i) => most && s.p && rod.every(([a, b], j) => Math.abs(dist(s.p[a], s.p[b]) / len[j] - 1) < 0.25) && (near(s.p, samples[i - 1]?.p) || near(s.p, samples[i + 1]?.p)), ok = samples.map((s, i) => sure(s) || firm(s, i));
      samples.forEach((s, i) => {
        if (!ok[i]) { blur++; return; }
        const up = raised(s.p, side), a = armAngle(s.p, side);
        if (!up) { low = -1; return; }
        if (a < 90) { low = i; blur = 0; }
        else if (a > 130 && low >= 0) {
          if (s.t - samples[low].t <= Math.max(1.2, 3.2 * step) + Math.min(2, blur) * step) {
            let b = low; for (let j = low - 1; j >= 0; j--) { const q = samples[j]; if (!ok[j]) continue; if (!raised(q.p, side) || armAngle(q.p, side) >= 105) break; b = j; }
            ev.push({ side, low: samples[low].t, ext: s.t, bent: samples[b].t });
          }
          low = -1;
        }
      });
      const vis = median(all.map(s => Math.min(...ARM[side].map(i => s.p[i].v))));
      return { ev, vis: vis || 0 };
    };
    let [R, L] = ['R', 'L'].map(k => run(k, CLEAR)); if (!R.ev.length && !L.ev.length) [R, L] = ['R', 'L'].map(k => run(k, -1)); // 整支影片都不夠清楚，就全部拿來找
    if (hand) return (hand === 'R' ? R : L).ev;
    if (R.ev.length !== L.ev.length) return R.ev.length > L.ev.length ? R.ev : L.ev;
    return R.vis >= L.vis ? R.ev : L.ev;
  }
  // 一鏢要細看的時間點：放鏢前後逐格，前面架鏢只取樣
  function fineTimes(ev, fps, dur, pts) {
    const d = 1 / Math.min(fps, 240), pre = Math.min(1.5, Math.max(0.4, 60 * d)), post = Math.min(0.5, Math.max(0.15, 20 * d)), out = [];
    const a = Math.max(0, ev.bent - 0.2, ev.low - 5), b = Math.max(a, ev.low - pre), c = Math.min(dur - 0.05, ev.ext + post), e = Math.min(dur - 0.05, ev.ext + 1.3);
    for (let t = a; t < b; t += 0.125) out.push(t);
    for (let t = b; t < c; t += d) out.push(t);
    for (let t = c; t < e; t += 0.125) out.push(t);
    // 對準每一格的正中間，不然剛好落在兩格交界時會重複或漏掉
    const seen = new Set(), add = i => !seen.has(i) && seen.add(i);
    if (!pts) return out.map(t => Math.floor(t * fps + 1e-6)).filter(add).map(i => (i + 0.5) / fps).filter(t => t < dur - 0.02);
    const last = pts.length - 1; let i = 0; const idx = [];
    const seekTo = t => { while (i < last && pts[i + 1] <= t) i++; return i; };
    out.filter(t => t < b).forEach(t => idx.push(seekTo(t))); for (let q = seekTo(b); q <= last && pts[q] < c; q++) idx.push(q); i = 0; out.filter(t => t >= c).forEach(t => idx.push(seekTo(t)));
    return idx.filter(add).sort((x, y) => x - y).map(q => q < last ? (pts[q] + pts[q + 1]) / 2 : pts[q] + 0.001).filter(t => t < dur - 0.005);
  }
  // 換算成那一格「開頭」的時間。瀏覽器有時回報開頭，有時沒回報、只知道我們要求的正中間；
  // 兩種混用會讓相鄰兩格的間隔變成 0.5 或 1.5 格，手肘速度算錯，放鏢點就每次不同
  function frameTime(t, fps, pts) {
    if (!pts) return Math.floor(t * fps + 0.25) / fps;
    let a = 0, b = pts.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (pts[m] <= t + 1e-6) a = m; else b = m - 1; }
    // 回報的時間可能比那一格的開頭早一點點，差不到四分之一格就算下一格。螢幕錄影的間隔忽長忽短，要用這兩格實際的間隔算，不然遇到特別短的間隔會跳過頭、漏掉真正的下一格
    return pts[a + 1] - t < 0.25 * Math.min(1 / fps, pts[a + 1] - pts[a]) ? pts[a + 1] : pts[a];
  }
  // 出手前後人幾乎不移動：骨架的軀幹大小或位置突然跳掉，就是偵測錯了
  const trunk = p => { const sx = (p[11].x + p[12].x) / 2, sy = (p[11].y + p[12].y) / 2, hx = (p[23].x + p[24].x) / 2, hy = (p[23].y + p[24].y) / 2; return { x: sx, y: sy, hy, T: Math.hypot(sx - hx, sy - hy) }; };
  function body(ps) { if (!ps.length) return null; const a = ps.map(trunk); return Object.fromEntries(['x', 'y', 'hy', 'T'].map(k => [k, median(a.map(q => q[k]))])); }
  function fits(p, b) { if (!p) return false; if (!b) return true; const q = trunk(p); return Math.abs(q.T / b.T - 1) < 0.25 && Math.hypot(q.x - b.x, q.y - b.y) < 0.3 * b.T; }
  function box(b, W, H) { const x0 = Math.max(0, b.x - b.T * 2.2), x1 = Math.min(W, b.x + b.T * 2.2), y0 = Math.max(0, b.y - b.T * 1.3), y1 = Math.min(H, b.hy + b.T * 1.6); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }
  function smooth(fr) {
    // 先去掉單格跳動，再用前後對稱的平滑（不會讓動作延遲）
    const ids = [...Array(33).keys()], n = fr.length;
    const med = fr.map((f, i) => ids.map(k => {
      const g = [fr[Math.max(0, i - 1)], f, fr[Math.min(n - 1, i + 1)]].map(q => q.p[k]);
      return { x: median(g.map(q => q.x)), y: median(g.map(q => q.y)), v: f.p[k].v };
    }));
    return fr.map((f, i) => {
      const w = [-1, 0, 1].map(j => med[i + j] ? [med[i + j], j ? 0.5 : 1] : null).filter(Boolean), W = w.reduce((s, q) => s + q[1], 0);
      return ids.map(k => ({ x: w.reduce((s, q) => s + q[0][k].x * q[1], 0) / W, y: w.reduce((s, q) => s + q[0][k].y * q[1], 0) / W, v: f.p[k].v }));
    });
  }
  // ── 抓錯的格子 ──
  const ease = (x, a, b) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); }; // 從 a 到 b，平順地由 0 變 1
  // 第 i 格的第 k 個關節應該在哪裡：前後約 h 秒的格子依可信度 w 加權，配一條直線。own＝false 時不看自己這一格
  function blend(fr, k, w, i, h, own = true) {
    let a = 0, b = 0, c = 0, x = 0, y = 0, u = 0, v = 0;
    fr.forEach((f, j) => { const e = (f.t - fr[i].t) / h; if ((j === i && !own) || Math.abs(e) > 3.2) return; const g = w[j] * Math.exp(-e * e / 2), p = f.p[k]; a += g; b += g * e; c += g * e * e; x += g * p.x; y += g * p.y; u += g * e * p.x; v += g * e * p.y; });
    c += 0.02 * a; const D = a * c - b * b; return D > 0 ? { x: (x * c - u * b) / D, y: (y * c - v * b) / D } : fr[i].p[k];
  }
  // 附近可信的格子不夠時，把範圍放寬到夠用為止
  function reach(fr, w, i, h, need, own = true) {
    for (let n = 0; n < 14; n++, h *= 1.2) { let s = 0; fr.forEach((f, j) => { if (j !== i || own) s += w[j] * Math.exp(-(((f.t - fr[i].t) / h) ** 2) / 2); }); if (s > need) break; } return h;
  }
  // 偵測有時會整副骨架抓錯，而且常常連續好幾格：手肘突然看不清楚、手臂突然變長變短、肩膀跳開。每一格給一個可信度（0～1）。
  // 手腕揮鏢時本來就快，用「跳開」判斷會誤殺 30 fps 的好格子，所以只看肩膀和手肘；取樣稀疏的前後段只看肩膀
  function trust(fr, side) {
    const [S, E, W] = ARM[side], n = fr.length, T = body(fr.map(f => f.p)).T, clear = [E, W].map(k => median(fr.map(f => f.p[k].v)));
    const gap = fr.map((f, i) => Math.min(i ? f.t - fr[i - 1].t : 9, i < n - 1 ? fr[i + 1].t - f.t : 9)), d0 = median(gap), dense = gap.map(g => g < 2.5 * d0);
    const bones = [[S, E], [E, W]], L = bones.map(([a, b]) => median(fr.filter((_, i) => dense[i]).map(f => dist(f.p[a], f.p[b]))));
    const first = fr.map((f, i) => [E, W].reduce((q, k, j) => q * (clear[j] > 0.3 ? 0.15 + 0.85 * ease(f.p[k].v / clear[j], 0.35, 0.8) : 1), 1) * bones.reduce((q, [a, b], j) => q * (1 - (dense[i] ? 0.95 : 0.6) * ease(Math.abs(dist(f.p[a], f.p[b]) / L[j] - 1), 0.2, 0.4)), 1));
    let w = first; for (let r = 0; r < 4; r++) w = first.map((q, i) => {
      const h = reach(fr, w, i, 1.5 * d0, 2.2, false), off = k => dist(blend(fr, k, w, i, h, false), fr[i].p[k]) / T; return q * (1 - ease(off(S), 0.07, 0.16)) * (dense[i] ? 1 - ease(off(E), 0.1, 0.22) : 1);
    });
    return { w, dense, d0 };
  }
  // ── 固定骨長的骨架（黑底影片用）──
  // 每個關節是各自偵測的，直接連起來，線段會忽長忽短。這裡先平滑每個關節（m），再從投擲手的肩膀開始，照每段骨頭的方向接出去（r）。
  // 長度用整鏢的中位數，所以骨頭只會轉動、不會伸縮。方向照原本的，手肘角度和顯示的數字差在 3° 內
  const DRAWN = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28], FEET = [27, 28, 29, 30, 31, 32], JOINTS = [...DRAWN, ...FEET.slice(2)]; // FEET：腳踝、腳跟、腳尖
  const go = (o, a, b, l) => { const d = dist(a, b) || 1; return { x: o.x + (b.x - a.x) / d * l, y: o.y + (b.y - a.y) / d * l }; }; // 從 o 出發，照 a → b 的方向走 l 那麼長
  function steady(fr, side, idx, { w: raw, dense }, swing) {
    const w = raw.map(x => Math.min(1, x / 0.2)); // 只有真的抓錯的格子才降權；看不清楚但位置正確的照用，揮鏢那幾格才不會被抹平
    const [S, E, W] = ARM[side], [S2, E2, W2] = ARM[side === 'R' ? 'L' : 'R'], t0 = fr[idx.rel].t - 1.5 * swing, t1 = fr[idx.rel].t + 0.8 * swing;
    fr.forEach((f, i) => { // 揮鏢那一段手很快，平滑要輕；瞄準和收手時重一點，身體最重
      const calm = ease(Math.max(t0 - f.t, f.t - t1) / swing, 0, 1.2), arm = reach(fr, w, i, swing * (0.13 + 0.37 * calm), dense[i] ? 1.9 : 1.3), sh = reach(fr, w, i, swing * (0.3 + 0.3 * calm), 2.6), rest = reach(fr, w, i, swing * 0.6, 2.6);
      f.m = f.s.map(q => ({ ...q })); JOINTS.forEach(k => { const q = blend(fr, k, w, i, k === E || k === W ? arm : k === S ? sh : rest); Object.assign(f.m[k], k === E || k === W ? mix(q, f.s[k], f.own?.[k] || 0) : q); });
    });
    const mid = (p, a, b) => ({ x: (p[a].x + p[b].x) / 2, y: (p[a].y + p[b].y) / 2 }), neck = p => mid(p, 11, 12), hip = p => mid(p, 23, 24), ear = p => mid(p, 7, 8);
    const good = fr.filter((_, i) => dense[i] && w[i] > 0.5), all = good.length > 5 ? good : fr, near = all.filter(f => f.t >= fr[idx.set].t && f.t <= fr[idx.rel].t), len = (a, b, l = all) => median(l.map(f => dist(a(f.m), b(f.m)))), J = k => p => p[k], arm = near.length > 3 ? near : all;
    const L = { ua: len(J(S), J(E), arm), fa: len(J(E), J(W), arm), sh: len(J(S), J(S2)), ua2: len(J(S2), J(E2)), fa2: len(J(E2), J(W2)), sp: len(neck, hip), hp: len(J(23), J(24)), nk: len(neck, ear), 23: len(J(23), J(25)), 24: len(J(24), J(26)), 25: len(J(25), J(27)), 26: len(J(26), J(28)) };
    fr.forEach(({ m }, i) => {
      const r = fr[i].r = m.map(q => ({ ...q })), put = (k, q) => Object.assign(r[k], q), next = (a, b, l) => put(b, go(r[a], m[a], m[b], l));
      next(S, S2, L.sh); next(S, E, L.ua); next(E, W, L.fa); next(S2, E2, L.ua2); next(E2, W2, L.fa2);
      const h = go(neck(r), neck(m), hip(m), L.sp), q = go({ x: 0, y: 0 }, m[23], m[24], L.hp / 2), e = go(neck(r), neck(m), ear(m), L.nk), e0 = ear(m);
      put(23, { x: h.x - q.x, y: h.y - q.y }); put(24, { x: h.x + q.x, y: h.y + q.y }); [23, 24, 25, 26].forEach(k => next(k, k + 2, L[k])); [0, 7, 8].forEach(k => put(k, { x: e.x + m[k].x - e0.x, y: e.y + m[k].y - e0.y }));
      fr[i].rt = { w: r[W], e: r[E], s: r[S] };
    });
    return L;
  }
  // 有拍到腳時，黑底骨架改成腳踩定、從腳踝往上接到腰。全部從肩膀往下接，誤差會累積到腳上，出手時整個下半身前後滑 3～5 公分。
  // 肩膀、手臂不變；腳踝移動 1 公分以內當作沒動，超過 4 公分才完全跟著動（真的踏步或抬腳）。長度的誤差留給軀幹，它畫的是虛線，看不出來
  function plant(th) {
    const fr = th.frames, L = th.L, cm = 25 / th.fore, [S, E, W] = ARM[th.side], [S2, E2, W2] = ARM[th.side === 'R' ? 'L' : 'R'], rest = FEET.map(k => ({ x: median(fr.slice(th.idx.set, th.idx.rel + 1).map(f => f.m[k].x)), y: median(fr.slice(th.idx.set, th.idx.rel + 1).map(f => f.m[k].y)) }));
    fr.forEach(({ m, r }) => {
      const put = (k, q) => { r[k].x = q.x; r[k].y = q.y; }, neck = p => mix(p[11], p[12], .5), n0 = neck(m); put(S2, m[S2]); put(E2, go(r[S2], m[S2], m[E2], L.ua2)); put(W2, go(r[E2], m[E2], m[W2], L.fa2));
      const e0 = mix(m[7], m[8], .5), e = go(n0, n0, e0, L.nk); [0, 7, 8].forEach(k => put(k, { x: e.x + m[k].x - e0.x, y: e.y + m[k].y - e0.y }));
      FEET.forEach((k, i) => put(k, mix(rest[i], m[k], ease(dist(rest[i], m[k]) * cm, 1, 4))));
      const legs = [27, 28].map(a => { const K = go(r[a], m[a], m[a - 2], L[a - 2]); return [K, go(K, m[a - 2], m[a - 4], L[a - 4])]; }), c = mix(legs[0][1], legs[1][1], .5), q = go({ x: 0, y: 0 }, m[23], m[24], L.hp / 2);
      legs.forEach(([K, H], i) => { const h = { x: c.x + (i ? q.x : -q.x), y: c.y + (i ? q.y : -q.y) }; put(23 + i, h); put(25 + i, { x: K.x + (h.x - H.x) / 2, y: K.y + (h.y - H.y) / 2 }); });
    });
  }
  // ── 身體重心 ──
  // 把身體分成 10 段，每一段的「占體重幾成」乘上「那一段重心的位置」再加總，用 Winter 的比例表（頭頸 8.1%、軀幹 49.7%、上臂 2.8%、
  // 前臂加手 2.2%、大腿 10%、小腿加腳 6.1%）。最後的數字是重心在那一段的哪裡（0 靠近軀幹，1 末端）
  function centre(p, hidden) { // hidden：被身體擋住的那隻手，當作垂在身體旁邊。那隻手只占 5%，差 10 公分也只影響重心 0.5 公分
    const neck = mix(p[11], p[12], .5), hip = mix(p[23], p[24], .5), g = [[.081, mix(p[7], p[8], .5)], [.497, mix(neck, hip, .5)]];
    for (const k of ['R', 'L']) {
      const [S, E, W] = ARM[k], H = k === 'R' ? 24 : 23; if (k === hidden) g.push([.05, mix(neck, hip, .55)]); else g.push([.028, mix(p[S], p[E], .436)], [.022, mix(p[E], p[W], .682)]);
      g.push([.1, mix(p[H], p[H + 2], .433)], [.061, mix(p[H + 2], p[H + 4], .606)]);
    }
    return { x: g.reduce((s, [w, q]) => s + w * q.x, 0), y: g.reduce((s, [w, q]) => s + w * q.y, 0) };
  }
  // 粗掃的骨架裡有沒有拍到兩隻腳：腳踝、腳跟、腳尖都看得清楚，而且沒有超出畫面。沒拍到腳就不算重心
  function feetIn(ps, W, H) { return ps.length > 0 && FEET.every(k => median(ps.map(p => p[k].v)) > SEEN && median(ps.map(p => Math.min(p[k].x, W - p[k].x, H - p[k].y))) > 0); }
  // 揮鏢快慢的尺（swing）：平滑要多重、慢動作放慢幾倍，都照它算。原本用「回拉最深到放鏢」的時間，但有些人回拉到底會停一下再往前揮，這段時間就會多算好幾倍。
  // 所以最多只算「手肘從 80° 伸到 150°」（rise）的 2.4 倍。量過 119 次出手：沒有停的最多 2.33 倍，停一下的職業選手是 4～6 倍
  const HOLD = 2.4;
  // 重複的畫面（same：和前一格是同一張，app.js 比對畫面決定的）。螢幕錄影、60 格的檔案裝 30 格的畫面，都會把同一張存成好幾格，手肘角度會被重複的格子拉走（量過差 8°），一格差幾度也會少算一半。
  // 每張新畫面只留第一格。例外是手機匯出慢動作：每隔幾格真的多停一格，拿掉會留下空檔、放鏢點會跑掉，所以停得比平常久的，照平常的間隔留著
  function single(fr) {
    const at = fr.map((f, i) => i && f.same ? -1 : i).filter(i => i >= 0); if (at.length === fr.length || at.length < 5) return fr; // at：每張新畫面從第幾格開始
    const stay = at.slice(1).map((b, k) => fr[b].t - fr[at[k]].t), usual = [...stay].sort((x, y) => x - y)[stay.length >> 2], out = [];
    at.forEach((i, k) => { out.push(fr[i]); if (stay[k] < 1.6 * usual) return; for (let j = i + 1; j < (at[k + 1] ?? fr.length); j++) if (fr[j].t - out[out.length - 1].t > 0.75 * usual) out.push(fr[j]); });
    return out;
  }
  function makeThrow(frames, side) {
    let fr = frames.filter(f => f.p); if (fr.length < 8) return null; fr = single(fr); if (fr.length < 8) return null;
    // 抓錯的格子先用前後可信的格子補回來，再算角度
    const sure = fr[0].p.map((_, k) => median(fr.map(f => f.p[k].v))), good = trust(fr, side); // sure：每個關節看不看得清楚，整鏢用同一個值，骨架才不會忽隱忽現
    const fixed = fr.map((f, i) => { if (good.w[i] >= 0.1) return f; const h = reach(fr, good.w, i, 1.2 * good.d0, 1.5, false); return { p: f.p.map((q, k) => ({ ...blend(fr, k, good.w, i, h, false), v: q.v })) }; }), sm = smooth(fixed);
    fr.forEach((f, i) => { f.s = sm[i]; f.s.forEach((q, k) => { q.v = sure[k]; }); f.a = armAngle(f.s, side); });
    const n = fr.length;
    let rel = 1, best = -1;
    for (let i = 1; i < n - 1; i++) {
      const v = (fr[i + 1].a - fr[i - 1].a) / (fr[i + 1].t - fr[i - 1].t);
      if (v > best && fr[i].a > 70 && fr[i].a < 150) { best = v; rel = i; }
    }
    let tb = rel;
    for (let i = rel - 1; i >= 0; i--) { if (fr[i].a < fr[tb].a) tb = i; else if (fr[i].a > fr[tb].a + 4) break; }
    // 放鏢：手肘從 80° 伸到 150° 要花 T，先用 T 的三成平滑，再取「伸直最快那一段」（最高速的 85% 以上）的正中間。
    // 只挑最快的一格會跟著小抖動跑，而且比鏢真正離手早；用三支影片、九次出手和逐格目測的離手點比較過
    const upTo = (i, deg) => { while (i < n - 1 && fr[i].a < deg) i++; return i; }, i80 = upTo(tb, 80), rise = Math.max(0.03, fr[upTo(i80, 150)].t - fr[i80].t), sw = 0.3 * rise;
    // 影片格數少時（手肘從 80° 伸到 150° 只有兩三格），揮鏢那幾格前後差很遠，和前後平均會偏掉：30 fps 最多偏 10°、手腕偏前臂的 19%，骨架線會離開手臂。
    // 手一路往前走、沒有跳回來，就相信這一格自己的位置（own：0 照樣平均～1 只用自己）。慢動作格數夠多，不受影響
    const few = 1 - ease(rise / good.d0, 5, 9), fore = median(fixed.map(f => dist(f.p[ARM[side][1]], f.p[ARM[side][2]])));
    if (few > 0) for (let i = tb + 1; i < n - 1 && good.dense[i]; i++) {
      fr[i].own = {}; for (const k of ARM[side].slice(1)) { const [a, b, c] = [-1, 0, 1].map(j => fixed[i + j].p[k]), u = dist(a, b), v = dist(b, c), o = few * ease(Math.max(u, v) / fore, 0.2, 0.4) * (1 - ease(Math.min(u, v) / (dist(a, c) || 1e-6), 0.55, 0.9)); Object.assign(fr[i].s[k], mix(fr[i].s[k], b, o)); fr[i].own[k] = o; }
      fr[i].a = armAngle(fr[i].s, side);
    }
    const sa = fr.map(f => { let a = 0, k = 0; fr.forEach(q => { const d = (q.t - f.t) / sw; if (Math.abs(d) < 3) { const g = Math.exp(-d * d / 2); a += q.a * g; k += g; } }); return a / k; });
    const sv = i => (sa[i + 1] - sa[i - 1]) / (fr[i + 1].t - fr[i - 1].t); let top1 = -1;
    for (let i = tb + 1; i < n - 1 && sa[i] < 175; i++) if (sa[i] > 80 && (top1 < 0 || sv(i) > sv(top1))) top1 = i;
    if (top1 > 0) {
      const fast = 0.85 * sv(top1); let a = top1, b = top1; while (a > tb + 1 && sv(a - 1) > fast) a--; while (b < n - 2 && sv(b + 1) > fast) b++;
      const mid = (fr[a].t + fr[b].t) / 2; rel = a; for (let i = a; i <= b; i++) if (Math.abs(fr[i].t - mid) <= Math.abs(fr[rel].t - mid) + 1e-6) rel = i;
    }
    // 骨架抓錯時會出現人做不到的角度（人沒有完整入鏡時常見），這種不列入
    if (fr[tb].a < 25 || fr[tb].a > 100 || fr[rel].a < 80 || fr[rel].a - fr[tb].a < 25) return null;
    // 架鏢：回拉開始之前的那一格
    let top = tb, peak = false;
    for (let i = tb - 1; i >= 0; i--) { if (fr[i].a > fr[top].a) top = i; else if (fr[i].a < fr[top].a - 2.5) { peak = true; break; } if (fr[top].a > 100) break; }
    // 有些人是一路把手折進來就瞄準，沒有先往外伸一點再回拉。這時往前找會一直找到舉手的途中，改用手肘角度停最久的地方（前後差 2.5° 以內）
    if (!peak) {
      const stay = i => { let a = i, b = i; while (a > 0 && Math.abs(fr[a - 1].a - fr[i].a) < 2.5) a--; while (b < tb && Math.abs(fr[b + 1].a - fr[i].a) < 2.5) b++; return fr[b].t - fr[a].t; };
      let most = 0, aim = top; for (let i = tb - 1; i >= top; i--) if (fr[i].a > fr[tb].a + 3 && stay(i) > most) { most = stay(i); aim = i; }
      if (fr[top].a > fr[aim].a + 12) top = aim; // 差不多時照原本的，差很多才是抓到舉手的途中
    }
    let set = top;
    for (let i = top; i < tb; i++) if (fr[i].a > fr[top].a - 0.25 * (fr[top].a - fr[tb].a)) set = i; else break;
    // 畫軌跡用的位置（w 手腕、e 手肘、s 肩膀）：依揮鏢快慢再平滑一次，去掉偵測的小抖動
    const swing = Math.max(0.05, Math.min(fr[rel].t - fr[tb].t, HOLD * rise)), [SH, EL, W] = ARM[side], put = (id, sg, at) => {
      const out = fr.map(f => { let x = 0, y = 0, k = 0; fr.forEach((q, i) => { const d = (q.t - f.t) / sg; if (Math.abs(d) < 3) { const g = Math.exp(-d * d / 2), p = at(q, i); x += p.x * g; y += p.y * g; k += g; } }); return { x: x / k, y: y / k }; });
      fr.forEach((f, i) => { (f.tr ||= {})[id] = out[i]; });
    };
    put('w', 0.05 * swing, q => q.s[W]); put('e', 0.08 * swing, q => q.s[EL]);
    // 肩膀在手臂快伸直時會誤跳好幾公分：先取前後一小段的中位數，再平滑
    const calm = fr.map(f => { const g = fr.filter(q => Math.abs(q.t - f.t) <= 0.3 * swing).map(q => q.s[SH]); return { x: median(g.map(p => p.x)), y: median(g.map(p => p.y)) }; });
    put('s', 0.15 * swing, (_, i) => calm[i]); fr.forEach(f => { f.w = f.tr.w; });
    // 丟完、手放下來那一段每 0.125 秒才取一格，和前後平均會讓標記慢半拍，所以直接用那一格自己的位置
    for (let i = rel + 1; i < n; i++) if (!good.dense[i]) { fr[i].s = fixed[i].p.map((q, k) => ({ ...q, v: sure[k] })); fr[i].a = armAngle(fr[i].s, side); }
    const L = steady(fr, side, { set, tb, rel }, good, swing);
    return { side, L, rise, frames: fr, idx: { set, tb, rel }, fore: median(fr.slice(tb, rel + 1).map(q => dist(q.s[EL], q.s[W]))) }; // fore＝前臂長（像素）
  }
  // 決定哪些部位要畫（v：1 畫、0 不畫）。被身體擋住或沒入鏡的部位，偵測還是會猜一個位置，畫出來會很奇怪，所以不畫。
  // 門檻 0.65：量過的影片，看得到的手 0.79 以上、腿 0.8 以上；被身體擋住的手 0.22 以下，剛好在畫面邊緣的腿約 0.5。
  // 三鏢用同一個判斷、兩條腿同進同出，才不會一鏢有、一鏢沒有，或只剩一條腿
  const SEEN = 0.65;
  function settle(ths) {
    const [, E2, W2] = ARM[ths[0].side === 'R' ? 'L' : 'R'], twin = { 25: 26, 26: 25, 27: 28, 28: 27, 29: 30, 30: 29, 31: 32, 32: 31 }, mean = k => ths.reduce((s, th) => s + th.frames[0].s[k].v, 0) / ths.length, show = ths[0].frames[0].s.map((_, k) => (mean(k) + mean(twin[k] ?? k)) / 2 > SEEN);
    // 保險：看不到另一隻手時，偵測常照著投擲手複製一隻。手腕在回拉和放鏢時都貼著投擲手的手腕，就是複製的
    if (ths.every(th => [th.idx.tb, th.idx.rel].every(i => dist(th.frames[i].m[W2], th.frames[i].m[ARM[th.side][2]]) < 1.2 * th.fore))) show[E2] = false;
    [[E2, W2], [23, 25], [24, 26], [25, 27], [26, 28], [27, 29], [28, 30], [27, 31], [28, 32]].forEach(([a, b]) => { if (!show[a]) show[b] = false; }); // 前一段沒畫，後一段也不畫，才不會有浮在半空的手腕或腳踝
    ARM[ths[0].side].forEach(k => { show[k] = true; }); // 投擲手是分析的主角，一定要畫（近拍時手肘的可信度可能只有 0.6）
    ths.forEach(th => th.frames.forEach(f => [f.s, f.m, f.r].forEach(a => a.forEach((q, k) => { q.v = show[k] ? 1 : 0; }))));
    // 兩隻腳都看得到才算重心（c）
    const feet = FEET.every(k => show[k]), hidden = show[W2] ? null : ths[0].side === 'R' ? 'L' : 'R';
    ths.forEach(th => { th.feet = feet; if (feet) { plant(th); th.frames.forEach(f => { f.c = centre(f.m, hidden); }); } });
  }
  // 兩隻腳踩在哪裡：架鏢到放鏢的中位數。front 是靠近鏢靶的那隻腳
  function stance(th, dir) {
    const f = th.frames.slice(th.idx.set, th.idx.rel + 1), at = k => ({ x: median(f.map(q => q.m[k].x)), y: median(f.map(q => q.m[k].y)) }), foot = A => { const heel = at(A + 2), toe = at(A + 4); return { ankle: at(A), heel, toe, x: (heel.x + toe.x) / 2 }; };
    const [a, b] = [foot(27), foot(28)], front = a.x * dir > b.x * dir ? a : b; return { front, rear: front === a ? b : a, ground: Math.max(...[a, b].flatMap(q => [q.heel.y, q.toe.y])) };
  }
  const LIFT = 110;
  function measure(th) {
    const [S, E, W] = ARM[th.side], f = th.frames, { set, tb, rel } = th.idx;
    const at = i => f[i].s, fore = median(f.slice(tb, rel + 1).map(q => dist(q.s[E], q.s[W]))), cm = 25 / fore;
    const last = at(Math.min(f.length - 1, rel + 3)); const dir = Math.sign(last[W].x - last[S].x) || 1;
    // 手臂快伸直時，單一格的肩膀座標會飄好幾公分，所以取手肘過 80° 到放鏢這一段的中位數
    const late = f.slice(tb, rel + 1).filter((q, i, l) => q.a > 80 || i === l.length - 1).map(q => q.s[S].x);
    // share：重心在兩腳之間的哪裡（0 後腳中間，1 前腳中間）。兩腳前後不到 12 公分分不出來（close）；站著瞄準時重心一定在兩腳範圍內，落在外面就是手機歪了（out）
    let com = null; if (th.feet) {
      const st = stance(th, dir), gap = (st.front.x - st.rear.x) * dir * cm, share = (f[set].c.x - st.rear.x) * dir * cm / gap, on = [st.front, st.rear].flatMap(q => [q.heel.x, q.toe.x]).map(x => (f[set].c.x - x) * dir * cm);
      com = { st, set: f[set].c, rel: f[rel].c, move: (f[rel].c.x - f[set].c.x) * dir * cm, gap, share, spot: Math.max(...on) < -3 || Math.min(...on) > 3 ? 'out' : gap < 12 ? 'close' : share > .7 ? 'front' : share < .3 ? 'rear' : 'mid' };
    }
    const swing = Math.min(f[rel].t - f[tb].t, HOLD * th.rise); let before = rel, after = Math.min(f.length - 1, rel + 1); while (before > 1 && f[before].same) before--; while (after < f.length - 1 && f[after].same) after++; // 一格差幾度：前後都要找到不同的畫面
    // 手肘高度：dip 是架鏢到回拉（負的是往下沉），lift 是前揮到手肘伸到 LIFT 度時，比回拉最深時高多少。
    // 不用放鏢那一格：一般速度的影片差一格就差 2～3 公分，三鏢會被當成不一樣。每一鏢都看伸到同一個角度的時候，同一鏢重算只差約 0.2 公分
    const y = i => at(i)[E].y, j = f.findIndex((q, i) => i > tb && q.a >= LIFT), part = j < 0 ? 0 : Math.max(0, Math.min(1, (LIFT - f[j - 1].a) / (f[j].a - f[j - 1].a || 1)));
    return {
      com, ang: { set: f[set].a, tb: f[tb].a, rel: f[rel].a }, cm, dir,
      relW: f[rel].w, dip: (y(set) - y(tb)) * cm, lift: (y(tb) - (j < 0 ? y(rel) : y(j - 1) + (y(j) - y(j - 1)) * part)) * cm,
      sway: (median(late) - at(set)[S].x) * dir * cm,
      dpf: Math.abs(f[after].a - f[before - 1].a) / 2,
      swing, slow: th.rise > 0.18 && swing > 0.25, // slow：是不是慢動作。手肘從 80° 伸到 150°（rise），量過的影片一般速度 0.05～0.13 秒，放慢 4 倍 0.25 秒以上
      paths: Object.fromEntries(['w', 'e', 's'].map(k => [k, f.slice(set, rel + 1).map(q => q.tr[k])])), bones: Object.fromEntries(['w', 'e', 's'].map(k => [k, f.slice(set, rel + 1).map(q => q.rt[k])])) // bones 是黑底骨架用的軌跡
    };
  }
  const range = a => Math.max(...a) - Math.min(...a), r0 = x => Math.round(x), up1 = x => Math.max(1, r0(x)); // up1：不到 1 公分的差別量不出來，都寫「約 1 公分」
  // ── 結果說明 ──
  // 敘述的順序：先說三鏢差多少，再說代表什麼，不一樣時才說可以檢查哪裡。有動不一定是錯，要對照落點看，一次只改一個地方。
  // LIM：三鏢相差多少以內算一樣。同一鏢重算時，角度約差 1°，手肘和肩膀約差 0.3 公分（標準差），只有量測誤差的話很少會超過
  const LIM = { set: 5, tb: 5, lift: 2, dip: 2, pos: 3, sway: 3 };
  // 每一項相差多少（d）、是分界的幾倍（x）。放鏢要每一鏢都看得清楚、也都確認過才算（sure）；bad 是放鏢看不清楚的那幾鏢
  function spread(ms, confirmed) {
    const dpf = ms.map(m => r0(m.dpf)), bad = ms.map((_, i) => i + 1).filter(i => dpf[i - 1] > FINE), rough = median(dpf), sure = !bad.length && confirmed, deg = k => range(ms.map(m => r0(m.ang[k]))), cm = k => r0(range(ms.map(m => m[k]))); // 都用四捨五入後的數字判斷，和畫面上寫的才會一致
    const d = { set: deg('set'), tb: deg('tb'), lift: cm('lift'), dip: cm('dip'), sway: cm('sway') }, lim = { ...LIM, rel: Math.max(6, 1.5 * rough) }; // 放鏢的時間點本來就可能差一格
    if (sure) { d.rel = deg('rel'); d.pos = r0(Math.max(0, ...ms.flatMap((a, i) => ms.slice(i + 1).map(b => dist(a.relW, b.relW)))) * median(ms.map(m => m.cm))); }
    return { d, x: Object.fromEntries(Object.keys(d).map(k => [k, d[k] / lim[k]])), sure, bad, dpf, rough };
  }
  // 最上面的重點：h 標題，t 一句話，list 是對照落點後怎麼做，miss 是沒有比到的。
  // 找超過分界最多的那一項。放鏢的角度和位置是前面動作的結果，所以前面有不一樣就先說前面，都一樣才說放鏢。全部沒有超過，就說每一鏢很接近。每一鏢都確認前先不說（null）
  const ITEM = { set: '架鏢角度', tb: '回拉深度', lift: '前揮時手肘的高度', dip: '回拉時手肘的高度', rel: '放鏢角度', pos: '放鏢位置', sway: '肩膀移動' };
  function verdict(ms, confirmed) {
    if (ms.length < 2) return { k: null, h: tr('只有一鏢，看不出每次是不是一樣'), t: tr('一次拍三鏢，才能比較。'), list: [], miss: '' }; if (!confirmed) return null;
    const { x, sure } = spread(ms, true), most = l => l.reduce((a, b) => x[b] > x[a] ? b : a), k = [most(['set', 'tb', 'dip', 'lift', 'sway']), ...sure ? [most(['rel', 'pos'])] : []].find(q => x[q] > 1), miss = sure ? '' : tr('放鏢那一刻看不清楚，沒有算進來。'), rows = l => l.map(r => r.map(s => tr(s)));
    return k ? { k, h: tr('先看這一項：{0}', tr(ITEM[k])), t: tr('{0}在這裡差比較多。接著看落點：', tr(ms.length === 3 ? '三鏢' : '兩鏢')), list: rows([['落點也散開', '先練這一項，一次只改一個地方。'], ['落點還是集中', '不用急著改。']]), miss }
      : { k: null, h: tr('從側面看，每一鏢都很接近'), t: tr('接著看落點：'), list: rows([['集中又準', '維持現在的動作。'], ['集中但偏了', '先檢查站的位置和瞄準方向。'], ['散開', '差別可能太小、量不出來，或在側面看不到的地方，例如手指和左右方向。']]), miss };
  }
  // 每一項的說明，照出手的順序。ok 是打勾或驚嘆號，h 標題，t 網頁用的完整句子，s 圖片用的短句
  function comments(ms, confirmed) {
    const out = [], n = ms.length, names = tr(n === 3 ? '三鏢' : '兩鏢'), add = (ok, h, t, s) => out.push({ ok, h: tr(h), t: glue(...t.filter(Boolean)), s }), { d, x, sure, bad, dpf, rough } = spread(ms, confirmed), same = k => x[k] <= 1, most = k => Math.max(...ms.map(m => Math.abs(m[k]))), alike = n > 1 && tr('每一鏢都差不多。');
    if (n > 1) { const a = same('set'), b = same('tb'); add(a && b, a && b ? '架鏢和回拉一致' : a ? '回拉深度不太一樣' : b ? '架鏢角度不太一樣' : '架鏢和回拉不太一樣', [tr('{0}的手肘角度，架鏢相差 {1}°，回拉最深時相差 {2}°。', names, d.set, d.tb), !a && tr('可以檢查每次舉起來瞄準的位置是不是一樣。'), !b && tr('可以檢查每次是不是拉到同一個地方。')], tr('架鏢差 {0}°，回拉差 {1}°', d.set, d.tb)); }
    { // 手肘高度：先看前揮時抬高多少，再看回拉時有沒有往下沉（超過一半的鏢都這樣才說）
      const a = same('lift'), b = same('dip'), up = ms.reduce((s, m) => s + m.lift, 0) / n, still = most('lift') <= LIM.lift, sink = ms.filter(m => m.dip <= -LIM.dip).length > n / 2, cm = Math.abs(r0(up)), sign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
      add(a && b, n === 1 ? '手肘高度' : !a || !b ? '手肘高度不太一樣' : still && !sink ? '手肘位置很固定' : '手肘高度一致', [
        ...!a ? [tr('前揮時手肘的高度變化：{0}。', ms.map((m, i) => tr('第 {0} 鏢 {1} 公分', i + 1, sign(r0(m.lift)))).join(tr('、'))), tr('可以檢查上臂和肩膀是不是每次都一樣動。')] : still ? [tr('前揮時，手肘高度變化在 2 公分以內。')] : [tr(up > 0 ? '前揮時，手肘抬高約 {0} 公分。' : '前揮時，手肘降低約 {0} 公分。', cm), alike, tr(up > 0 ? '抬高不一定是錯，重點是每次都一樣。' : '有移動不一定是錯，重點是每次都一樣。')],
        !b ? tr('回拉時手肘的高度最多差約 {0} 公分，可以檢查上臂是不是每次都停在同一個高度。', up1(d.dip)) : sink && tr('回拉時手肘往下沉約 {0} 公分，可以檢查上臂是不是跟著掉下來。', Math.abs(r0(ms.reduce((s, m) => s + m.dip, 0) / n)))
      ], !a || !b ? tr('每一鏢最多差約 {0} 公分', up1(Math.max(d.lift, d.dip))) : still ? tr('變化在 2 公分以內') : tr(up > 0 ? '抬高約 {0} 公分' : '降低約 {0} 公分', cm));
    }
    if (n > 1) {
      if (!bad.length && !confirmed) add(false, '放鏢點還沒確認', [tr('自動抓的放鏢點可能差幾格，角度會差 10° 以上。每一鏢都確認後，才會比較放鏢角度和位置。')], tr('放鏢角度僅供參考'));
      if (bad.length === n) add(false, '放鏢角度只能粗看', [tr('這支影片在放鏢時，一格就差約 {0}°。想比較放鏢點，請用慢動作拍。', rough)], tr('一格就差約 {0}°，請用慢動作拍', rough));
      else if (bad.length) { const l = bad.map(i => dpf[i - 1]), a = Math.min(...l), b = Math.max(...l), who = bad.join(tr('、')), deg = a === b ? a : a + tr('～') + b; add(false, '放鏢角度只能粗看', [tr('第 {0} 鏢在放鏢時，一格就差約 {1}°。想比較放鏢點，每一鏢都要用慢動作拍。', who, deg)], tr('第 {0} 鏢一格就差約 {1}°', who, deg)); }
      if (sure) { const ok = same('rel') && same('pos'); add(ok, ok ? '放鏢一致' : '放鏢不太一樣', [tr('{0}放鏢時，手肘角度相差 {1}°，手腕位置最多差約 {2} 公分。', names, d.rel, up1(d.pos)), !ok && tr('可以檢查每次是不是在同一個位置放開。')], tr('角度差 {0}°，手腕差約 {1} 公分', d.rel, up1(d.pos))); }
    }
    { const sw = up1(most('sway')), ok = same('sway'), calm = most('sway') <= LIM.sway; add(ok && (calm || n > 1), !ok ? '肩膀移動不太一樣' : calm ? '肩膀穩定' : n > 1 ? '肩膀移動的幅度一致' : '肩膀移動比較多', [tr('架鏢到放鏢，肩膀前後移動最多約 {0} 公分。', sw), ...!ok ? [tr('每一鏢移動的距離最多差約 {0} 公分。', up1(d.sway)), tr('可以檢查出手時身體有沒有往前衝。')] : calm ? [] : [alike, tr('有移動不一定是錯，重點是每次都一樣。')]], tr('前後移動最多約 {0} 公分', sw)); }
    return out;
  }
  // 重心的說明。不說移動多少算好壞（查過的飛鏢研究沒有寫），只看每一鏢是不是一樣，不一樣時說可以檢查哪裡
  const SPOT = { front: '前腳', mid: '兩腳中間', rear: '後腳' };
  function balance(ms) {
    const cs = ms.map(m => m.com), n = cs.length, names = tr(n === 3 ? '三鏢' : '兩鏢'), out = [], add = (h, t) => out.push({ h: tr(h), t }), one = cs.every(c => c.spot === cs[0].spot), spot = c => tr(SPOT[c.spot]);
    if (cs.some(c => c.spot === 'out')) add('瞄準時的重心', tr('重心線落在兩腳外面，手機可能歪了，看不出在前腳還是後腳。'));
    else if (cs.some(c => c.spot === 'close')) add('瞄準時的重心', tr('兩腳前後靠得很近，分不出在前腳還是後腳。'));
    else add('瞄準時的重心', one ? (n > 1 ? tr('{0}都落在{1}。', names, spot(cs[0])) : tr('落在{0}。', spot(cs[0]))) : cs.map((c, i) => tr('第 {0} 鏢落在{1}。', i + 1, spot(c))).join(''));
    const far = cs.reduce((a, c) => Math.abs(c.move) > Math.abs(a.move) ? c : a), d = r0(Math.abs(far.move)); // 小於 1 公分的移動量不出來
    const gap = r0(range(cs.map(c => c.move))); add('架鏢到放鏢的移動', d < 2 ? tr('約 1 公分以內，等於沒動。') : glue(tr(far.move > 0 ? '最多往前約 {0} 公分。' : '最多往後約 {0} 公分。', d), n < 2 ? '' : gap < 2 ? tr('每一鏢都差不多。') : tr('每一鏢移動的距離最多差約 {0} 公分。', gap), tr('有移動不一定是錯，重點是每次都一樣。')));
    if (n > 1) { const g = r0(range(cs.map(c => c.set.x)) * median(ms.map(m => m.cm))); add('每一鏢的重心位置', g < 2 ? tr('瞄準時，{0}相差約 1 公分以內。', names) : glue(tr('瞄準時，{0}最多相差約 {1} 公分。', names, g), tr('可以檢查每次站的位置是不是一樣。'))); }
    return out;
  }
  // ── 和標準動作比 ──
  // 每一鏢換成同一種進度：架鏢 0、回拉 1、放鏢 2，之後每過一次前揮的時間加 1，每 0.05 記一次手肘角度 a 和上臂角度 u（手肘比肩膀高是正的）。
  // 只比角度，不比位置，所以人在畫面的哪裡、遠近、手臂長短、左右手、慢動作幾倍都不影響。標準動作要存的也只有這些數字
  const PER = 20, ERR = 4; // PER：一段分幾格。ERR：量測誤差，同一鏢換瀏覽器、裁切、左右相反，角度差都在 4° 以內
  const slope = (f, dir) => Math.atan2(f.tr.s.y - f.tr.e.y, (f.tr.e.x - f.tr.s.x) * dir) * 180 / Math.PI;
  const progress = (th, t) => { const { set, tb, rel } = th.idx, [a, b, c] = [set, tb, rel].map(i => th.frames[i].t); return t <= b ? Math.max(0, (t - a) / (b - a || 1)) : 1 + (t - b) / (c - b); };
  function curve(th) {
    const f = th.frames, { set, tb, rel } = th.idx, [t0, t1, t2] = [set, tb, rel].map(i => f[i].t), last = f[f.length - 1].t, { dir, dpf } = measure(th), a = [], u = []; let i = 1;
    for (let n = 0; n <= 3 * PER; n++) {
      const q = n / PER, t = q <= 1 ? t0 + (t1 - t0) * q : t1 + (t2 - t1) * (q - 1); if (t > last + 1e-6) break; while (i < f.length - 1 && f[i].t < t) i++;
      const A = f[i - 1], B = f[i], k = Math.min(1, Math.max(0, (t - A.t) / (B.t - A.t || 1))), r2 = x => { const y = Math.round(x * 100) / 100; return Math.round(y) === Math.round(x) ? y : y - 0.01; }; a.push(r2(A.a + (B.a - A.a) * k)); u.push(r2(slope(A, dir) + (slope(B, dir) - slope(A, dir)) * k)); // 留兩位小數，顯示時才不會四捨五入兩次、和表格差 1°
    }
    return { a, u, dpf: r0(dpf) };
  }
  // 標準動作在某個進度的角度，沒有記錄就回傳 null
  function pose(c, q) { const x = q * PER, i = Math.min(c.a.length - 2, Math.max(0, Math.floor(x))), k = Math.max(0, x - i); return k > 1.001 ? null : { a: c.a[i] + (c.a[i + 1] - c.a[i]) * k, u: c.u[i] + (c.u[i + 1] - c.u[i]) * k }; }
  // 放鏢時一格差幾度（dpf）決定放鏢能比到什麼程度：FINE 以內比得準；到 COARSE 之間只能粗看，差距要超過「一格的誤差」才算；再多就不比
  const FINE = 8, COARSE = 16, worst = l => Math.max(...l);
  // 照「動作再現性」：先算三鏢之間差多少（own），再算和標準差多少（d）。放鏢只拿看得最清楚的那幾鏢來比（mine 是它們一格差幾度）。
  // rough：前揮那段比不準，只比架鏢到回拉。rel：放鏢怎麼比（'fine'、'coarse'、'none'），who 是哪一支影片格數不夠，lim 是差多少以上才算不同
  function versus(ths, std) {
    const cs = ths.map(curve), good = cs.filter(c => c.dpf <= FINE), own1 = [good, cs.filter(c => c.dpf <= COARSE), cs].find(l => l.length), avg = l => l.reduce((s, v) => s + v, 0) / l.length, mine = worst(own1.map(c => c.dpf)), top = Math.max(mine, std.dpf), rough = top > FINE, rel = !rough ? 'fine' : top <= COARSE ? 'coarse' : 'none', who = std.dpf > FINE && mine > FINE ? 'both' : std.dpf > FINE ? 'std' : 'mine', R = 2 * PER;
    // 三鏢之間只看自己的影片：每一鏢都看得清楚才比整個動作，標準影片慢不慢沒有關係
    const whole = good.length === cs.length, n = whole ? R : PER, rms = (x, y) => Math.sqrt(x.slice(0, n + 1).reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / (n + 1)), pairs = cs.flatMap((x, i) => cs.slice(i + 1).map(y => [x, y])), own = pairs.length ? { a: avg(pairs.map(([x, y]) => rms(x.a, y.a))), u: avg(pairs.map(([x, y]) => rms(x.u, y.u))), whole } : null;
    const at = (l, i) => ({ a: avg(l.map(c => c.a[i])) - std.a[i], u: avg(l.map(c => c.u[i])) - std.u[i] }), step = c => { const da = Math.abs(c.a[R + 1] - c.a[R - 1]), du = Math.abs(c.u[R + 1] - c.u[R - 1]); return { a: c.dpf, u: da > 1 ? Math.min(c.dpf, c.dpf * du / da) : c.dpf }; }, all = [...own1, std].map(step); // step：放鏢時上臂一格差幾度，用手肘的比例換算
    return { cs, std, rough, rel, who, mine, own, lim: rel === 'coarse' ? { a: ERR + worst(all.map(q => q.a)), u: ERR + worst(all.map(q => q.u)) } : { a: ERR, u: ERR }, d: { set: at(cs, 0), tb: at(cs, PER), rel: rel === 'none' ? null : at(own1, R) } };
  }
  const glue = (...l) => l.reduce((a, b) => a + (b && /[!-~]$/.test(a) ? ' ' : '') + b, ''); // 把句子接起來，英文句子中間要有空格
  // 比較的說明。只說哪裡不同，不說對錯；差在誤差以內就說差不多
  function versusNotes(v, confirmed) {
    const out = [], add = (h, t) => out.push({ h: tr(h), t }), n = v.cs.length, say = (x, lim, less, more, same) => Math.abs(r0(x)) <= lim ? tr(same) : tr(x < 0 ? less : more, Math.abs(r0(x)));
    if (v.own) add(n === 3 ? '三鏢之間' : '兩鏢之間', glue(tr(v.own.whole ? '整個動作的手肘角度平均差 {0}°，上臂平均差 {1}°。' : '架鏢到回拉，手肘角度平均差 {0}°，上臂平均差 {1}°。', v.own.a.toFixed(1), v.own.u.toFixed(1)), tr(Math.max(v.own.a, v.own.u) <= ERR ? '在量測誤差以內，看不出差別。' : '先練到每一鏢都一樣，再看和標準差多少。')));
    // 放鏢時一格差幾度，是哪一支影片
    const slow = () => [tr(v.who === 'both' ? '兩支影片' : v.who === 'std' ? '標準動作' : '你的影片'), v.who === 'std' ? v.std.dpf : v.who === 'mine' ? v.mine : Math.max(v.std.dpf, v.mine)];
    for (const [k, h] of [['set', '架鏢和標準比'], ['tb', '回拉和標準比'], ['rel', '放鏢和標準比']]) {
      const d = v.d[k], last = k === 'rel'; if (!d) { add(h, tr('{0}在放鏢時，一格就差約 {1}°，比不準，所以不比。放得更慢的影片才看得出來。', ...slow())); continue; }
      const lim = last ? v.lim : { a: ERR, u: ERR }, same = Math.abs(r0(d.a)) <= lim.a && Math.abs(r0(d.u)) <= lim.u;
      add(h, glue(same ? tr(last && v.rel === 'coarse' ? '看不出差別。' : '手肘和上臂都差不多。') : tr('{0}，{1}。', say(d.a, lim.a, '手肘多彎約 {0}°', '手肘少彎約 {0}°', '手肘差不多'), say(d.u, lim.u, '上臂低約 {0}°', '上臂高約 {0}°', '上臂差不多')), last && v.rel === 'coarse' ? tr('{0}在放鏢時，一格就差約 {1}°，只能粗看。', ...slow()) : '', last && !confirmed ? tr('放鏢點確認後會更準。') : ''));
    }
    return out;
  }
  // 手臂伸直後的長度 ÷ 瞄準時前臂的長度。手臂是指向鏢靶的，鏡頭越斜，在畫面上就越短；瞄準時前臂接近垂直，不受影響
  function stretch(th) {
    const [S, E, W] = ARM[th.side], { set, tb, rel } = th.idx, f = th.frames, full = f.filter((q, i) => i > rel && q.t < f[rel].t + 1.5 * HOLD * th.rise + 0.1 && q.a > 150).map(({ s }) => dist(s[S], s[E]) + dist(s[E], s[W])); return full.length ? median(full) / median(f.slice(set, tb + 1).map(({ s }) => dist(s[E], s[W]))) : null;
  }
  // 拍攝提醒：回傳 [原文, 數字…]，顯示時才翻譯，切換語言才跟得上
  function quality(ths, fps) {
    // 不能用肩膀寬度判斷：側身站的人從胸口那一側拍，肩膀本來就很寬（正側面也量到 0.78），會誤報。
    // 正側面拍的影片都在 1.95～2.7，1.7 大約是鏡頭偏 40 度以上
    const q = [], r = ths.map(stretch).filter(Boolean), ms = ths.map(measure), fast = ms.map((m, i) => m.slow ? 0 : i + 1).filter(Boolean); if (r.length && median(r) < 1.7) q.push(['看起來不是正側面，角度會不準。鏡頭請和投擲方向垂直。']);
    if (fast.length === ths.length) { if (fps < 45) q.push(['這支影片約 {0} fps，放鏢瞬間只有一兩格，建議用 60 fps 或慢動作拍。', Math.round(fps)]); } else if (fast.length) q.push(['第 {0} 鏢是一般速度，放鏢瞬間只有一兩格，角度只能粗看。', fast]);
    return q;
  }
  // 選標準動作時先選哪一鏢：放鏢時一格差最少的（慢動作）。差不多就用第一鏢
  function clearest(ths) { const d = ths.map(t => r0(measure(t).dpf)), i = d.indexOf(Math.min(...d)); return d[0] > FINE && d[i] < 0.75 * d[0] ? i : 0; }
  return { ARM, DRAWN, FEET, dist, median, angle, armAngle, findThrows, fineTimes, frameTime, body, fits, box, trust, centre, feetIn, stance, makeThrow, SEEN, settle, measure, spread, verdict, comments, balance, ERR, PER, progress, curve, pose, versus, versusNotes, FINE, COARSE, stretch, quality, clearest };
})();
