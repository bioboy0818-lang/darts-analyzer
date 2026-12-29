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
  const armAngle = (p, side) => angle(...ARM[side].map(i => p[i]));
  function raised(p, side) {
    const [s, , w] = ARM[side].map(i => p[i]);
    const hip = { x: (p[23].x + p[24].x) / 2, y: (p[23].y + p[24].y) / 2 };
    return w.y < s.y + 0.35 * dist(s, hip);
  }
  // 粗略掃描：手肘從彎（<90°）快速變直（>130°），而且手舉在肩膀附近
  function findThrows(samples, step) {
    const run = side => {
      const ev = []; let low = -1;
      samples.forEach((s, i) => {
        if (!s.p) return;
        const up = raised(s.p, side), a = armAngle(s.p, side);
        if (!up) { low = -1; return; }
        if (a < 90) low = i;
        else if (a > 130 && low >= 0) {
          if (s.t - samples[low].t <= Math.max(1.2, 3.2 * step)) {
            let b = low;
            while (b > 0 && samples[b - 1].p && raised(samples[b - 1].p, side) && armAngle(samples[b - 1].p, side) < 105) b--;
            ev.push({ side, low: samples[low].t, ext: s.t, bent: samples[b].t });
          }
          low = -1;
        }
      });
      const vis = median(samples.filter(s => s.p).map(s => Math.min(...ARM[side].map(i => s.p[i].v))));
      return { ev, vis: vis || 0 };
    };
    const R = run('R'), L = run('L');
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
    const e = t + 0.25 / fps; let a = 0, b = pts.length - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (pts[m] <= e) a = m; else b = m - 1; }
    return pts[a];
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
  function makeThrow(frames, side) {
    const fr = frames.filter(f => f.p); if (fr.length < 8) return null;
    const sm = smooth(fr), sure = sm[0].map((_, k) => median(fr.map(f => f.p[k].v))); // 每個關節看不看得清楚，整鏢用同一個值，骨架才不會忽隱忽現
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
    const upTo = (i, deg) => { while (i < n - 1 && fr[i].a < deg) i++; return i; }, i80 = upTo(tb, 80), sw = 0.3 * Math.max(0.03, fr[upTo(i80, 150)].t - fr[i80].t);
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
    let top = tb;
    for (let i = tb - 1; i >= 0; i--) { if (fr[i].a > fr[top].a) top = i; else if (fr[i].a < fr[top].a - 2.5) break; if (fr[top].a > 100) break; }
    let set = top;
    for (let i = top; i < tb; i++) if (fr[i].a > fr[top].a - 0.25 * (fr[top].a - fr[tb].a)) set = i; else break;
    // 畫軌跡用的位置（w 手腕、e 手肘、s 肩膀）：依揮鏢快慢再平滑一次，去掉偵測的小抖動
    const swing = Math.max(0.05, fr[rel].t - fr[tb].t), [SH, EL, W] = ARM[side], put = (id, sg, at) => {
      const out = fr.map(f => { let x = 0, y = 0, k = 0; fr.forEach((q, i) => { const d = (q.t - f.t) / sg; if (Math.abs(d) < 3) { const g = Math.exp(-d * d / 2), p = at(q, i); x += p.x * g; y += p.y * g; k += g; } }); return { x: x / k, y: y / k }; });
      fr.forEach((f, i) => { (f.tr ||= {})[id] = out[i]; });
    };
    put('w', 0.05 * swing, q => q.s[W]); put('e', 0.08 * swing, q => q.s[EL]);
    // 肩膀在手臂快伸直時會誤跳好幾公分：先取前後一小段的中位數，再平滑
    const calm = fr.map(f => { const g = fr.filter(q => Math.abs(q.t - f.t) <= 0.3 * swing).map(q => q.s[SH]); return { x: median(g.map(p => p.x)), y: median(g.map(p => p.y)) }; });
    put('s', 0.15 * swing, (_, i) => calm[i]); fr.forEach(f => { f.w = f.tr.w; });
    return { side, frames: fr, idx: { set, tb, rel }, fore: median(fr.slice(tb, rel + 1).map(q => dist(q.s[EL], q.s[W]))) }; // fore＝前臂長（像素）
  }
  function measure(th) {
    const [S, E, W] = ARM[th.side], f = th.frames, { set, tb, rel } = th.idx;
    const at = i => f[i].s, fore = median(f.slice(tb, rel + 1).map(q => dist(q.s[E], q.s[W]))), cm = 25 / fore;
    const last = at(Math.min(f.length - 1, rel + 3)); const dir = Math.sign(last[W].x - last[S].x) || 1;
    // 手臂快伸直時，單一格的肩膀座標會飄好幾公分，所以取手肘過 80° 到放鏢這一段的中位數
    const late = f.slice(tb, rel + 1).filter((q, i, l) => q.a > 80 || i === l.length - 1).map(q => q.s[S].x);
    return {
      ang: { set: f[set].a, tb: f[tb].a, rel: f[rel].a }, cm, dir,
      relW: f[rel].w, elbowUp: (at(tb)[E].y - at(rel)[E].y) * cm,
      sway: (median(late) - at(set)[S].x) * dir * cm,
      dpf: Math.abs(f[Math.min(f.length - 1, rel + 1)].a - f[rel - 1].a) / 2,
      swing: f[rel].t - f[tb].t,
      paths: Object.fromEntries(['w', 'e', 's'].map(k => [k, f.slice(set, rel + 1).map(q => q.tr[k])]))
    };
  }
  const range = a => Math.max(...a) - Math.min(...a), r0 = x => Math.round(x);
  // 評語：ok 是打勾或驚嘆號，h 標題，t 網頁用的完整句子，s 圖片用的短句
  function comments(ms, confirmed) {
    const out = [], add = (ok, h, t, s) => out.push({ ok, h: tr(h), t, s });
    if (ms.length > 1) {
      const cm = median(ms.map(m => m.cm)), names = tr(ms.length === 3 ? '三鏢' : '兩鏢');
      const rough = median(ms.map(m => m.dpf)), sure = rough <= 8 && confirmed;
      if (rough <= 8 && !confirmed) add(false, '放鏢點還沒確認', tr('自動抓的放鏢點可能差幾格，角度會差 10° 以上。每一鏢都確認後，才會比較放鏢角度和位置。'), tr('放鏢角度僅供參考'));
      if (rough > 8) add(false, '放鏢角度只能粗看', tr('這支影片在放鏢時，一格就差約 {0}°。想比較放鏢點，請用慢動作拍。', r0(rough)), tr('一格就差約 {0}°，請用慢動作拍', r0(rough)));
      const rr = range(ms.map(m => r0(m.ang.rel))), lim = Math.max(6, 1.5 * rough); // 時間點本來就可能差一格
      if (sure) add(rr <= lim, rr <= lim ? '放鏢角度一致' : '放鏢角度差比較多', tr(rr <= lim ? '{0}放鏢時手肘角度相差 {1}°。' : '{0}放鏢時手肘角度相差 {1}°，試著每次在同一個位置放開。', names, rr), tr('相差 {0}°', rr));
      const tr0 = range(ms.map(m => r0(m.ang.tb)));
      add(tr0 <= 5, tr0 <= 5 ? '回拉深度一致' : '回拉深度不太一樣', tr(tr0 <= 5 ? '{0}回拉最深時相差 {1}°。' : '{0}回拉最深時相差 {1}°，回拉的終點可以找一個固定的感覺。', names, tr0), tr('最深時相差 {0}°', tr0));
      let d = 0; ms.forEach((a, i) => ms.forEach((b, j) => { if (j > i) d = Math.max(d, dist(a.relW, b.relW)); }));
      d *= cm; if (sure) add(d <= 3, d <= 3 ? '放鏢位置集中' : '放鏢位置比較分散', tr('放鏢時手腕位置最多差約 {0} 公分。', d.toFixed(1)), tr('手腕位置最多差約 {0} 公分', d.toFixed(1)));
    }
    const sw = Math.max(...ms.map(m => Math.abs(m.sway))).toFixed(1);
    add(sw <= 3, sw <= 3 ? '肩膀穩定' : '肩膀移動比較多', tr('架鏢到放鏢，肩膀前後移動最多約 {0} 公分。', sw), tr('前後移動最多約 {0} 公分', sw));
    const el = Math.max(...ms.map(m => Math.abs(m.elbowUp))).toFixed(1);
    add(true, '手肘高度', tr('前揮到放鏢，手肘高度變化最多約 {0} 公分。', el), tr('前揮時變化最多約 {0} 公分', el));
    return out;
  }
  // 拍攝提醒：回傳 [原文, 數字…]，顯示時才翻譯，切換語言才跟得上
  function quality(samples, info) {
    const q = [], ok = samples.filter(s => s.p);
    if (ok.length) {
      const ratio = median(ok.map(s => Math.abs(s.p[11].x - s.p[12].x) / (Math.abs((s.p[23].y + s.p[24].y) / 2 - (s.p[11].y + s.p[12].y) / 2) || 1)));
      if (ratio > 0.75) q.push(['看起來不是正側面，角度會不準。鏡頭請和投擲方向垂直。']);
    }
    if (info.fps < 45 && !info.slow) q.push(['這支影片約 {0} fps，放鏢瞬間只有一兩格，建議用 60 fps 或慢動作拍。', Math.round(info.fps)]);
    return q;
  }
  return { ARM, dist, median, angle, armAngle, findThrows, fineTimes, frameTime, body, fits, box, makeThrow, measure, comments, quality };
})();
