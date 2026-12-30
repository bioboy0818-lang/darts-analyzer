// 畫面：骨架、軌跡、黑底骨架、飛鏢飛行、比較圖。座標先用影片像素，畫的時候才換算
const Draw = (() => {
  const COL = ['#ff4d4d', '#4a9bff', '#ffd92e'], GOLD = '#e0b04c', MINT = '#8fe6c4', INK = '#f7f2e6', DIM = '#c3b796', DARK = '#14110b', OFF = '#6d6145';
  const font = () => window.I18N?.lang === 'ja' ? '-apple-system,"Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif' : '-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';
  // max：最寬可以用多少，超過就把字縮小（英文、日文比較長）
  const text = (c, s, x, y, size, col = INK, al = 'left', w = 600, max = 0) => {
    c.font = `${w} ${size}px ${font()}`; if (max) { const m = c.measureText(s).width; if (m > max) c.font = `${w} ${size * max / m}px ${font()}`; }
    c.fillStyle = col; c.textAlign = al; c.fillText(s, x, y);
  };
  // 把一段字折成好幾行。中文、日文逐字折，英文逐詞折，標點不放在行首
  function wrap(c, s, size, max) {
    c.font = `500 ${size}px ${font()}`; const out = []; let row = '';
    for (const w of s.match(/[\x21-\x7e°’“”–～]+[，。、：；]?\s*|[^\x21-\x7e][，。、：；]?/g) || []) { if (row && c.measureText((row + w).trim()).width > max) { out.push(row.trim()); row = ''; } row += w; } if (row.trim()) out.push(row.trim()); return out;
  }
  const line = (c, pts, col, w, dash) => { if (pts.length < 2) return; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.strokeStyle = col; c.lineWidth = w; c.lineCap = dash && dash[0] ? 'butt' : 'round'; c.lineJoin = 'round'; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); };
  const dot = (c, p, r, fill, st) => { c.beginPath(); c.arc(p.x, p.y, r, 0, 7); if (fill) { c.fillStyle = fill; c.fill(); } if (st) { c.strokeStyle = st; c.lineWidth = r * .45; c.stroke(); } };
  // 軌跡的線型：手腕實線、手肘虛線、肩膀點線。顏色代表第幾鏢
  const ARMS = ['w', 'e', 's'], NAME = { w: '手腕', e: '手肘', s: '肩膀', d: '飛鏢' }, DASH = { w: null, e: [2.2, 1.5], s: [0, 1.9] }, WIDE = { w: 1, e: .85, s: 1.05 };
  const trace = (c, pts, part, col, w) => line(c, pts, col, w * WIDE[part], DASH[part]?.map(d => d * w));
  const arms = parts => ARMS.filter(k => parts.includes(k)), many = n => n === 3 ? '三鏢' : n === 2 ? '兩鏢' : '這一鏢';
  const title = n => T(many(n) + '的軌跡：架鏢 → 放鏢'), nth = i => T('第 {0} 鏢', i + 1);

  function bg(c, w, h) { const g = c.createLinearGradient(0, 0, w * .4, h); g.addColorStop(0, '#1b160d'); g.addColorStop(.45, '#33280f'); g.addColorStop(1, '#0f1a17'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  function brand(c, w) { const k = w / 720; c.strokeStyle = MINT; c.lineWidth = 1.5 * k; c.beginPath(); c.roundRect(28 * k, 24 * k, 190 * k, 34 * k, 17 * k); c.stroke(); text(c, 'MILU DARTS LAB', 123 * k, 47 * k, 17 * k, MINT, 'center'); }
  function head(c, w, sub) {
    const k = w / 720; brand(c, w); text(c, T('咪路老師的飛鏢記錄'), w - 28 * k, 47 * k, 18 * k, DIM, 'right', 500);
    text(c, T('飛鏢出手動作分析'), 28 * k, 104 * k, 40 * k, INK, 'left', 700, 664 * k); if (sub) text(c, sub, 28 * k, 142 * k, 25 * k, GOLD, 'left', 600, 664 * k);
  }
  // 黑底影片的抬頭：只留品牌和目前是第幾鏢、什麼動作
  function headDark(c, w, h, sub) { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); brand(c, w); text(c, sub, w - 28, 50, 28, INK, 'right', 600, 420); }

  // 機械骨架：空心連桿加雙圈關節。看不清楚的關節不畫；u 是粗細，hot 是投擲手的顏色
  function mech(c, s, m, side, u, hot = MINT, only = false, feet = false) {
    const P = i => m(s[i]), ok = (...a) => a.every(i => (s[i].v ?? 1) > .5), arm = Darts.ARM[side], rest = Darts.ARM[side === 'R' ? 'L' : 'R'];
    const rod = (a, b, w, col) => { line(c, [a, b], col, w); line(c, [a, b], '#000', w * .6); line(c, [a, b], col, w * .09); };
    const joint = (p, r, col) => { dot(c, p, r, '#000'); c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.strokeStyle = col; c.lineWidth = r * .3; c.stroke(); dot(c, p, r * .36, col); };
    const mid = (a, b) => ({ x: (P(a).x + P(b).x) / 2, y: (P(a).y + P(b).y) / 2 });
    if (!only) {
      c.save(); c.globalAlpha = .5; const neck = mid(11, 12), hip = mid(23, 24), ear = mid(7, 8), R = 46 * u;
      [[rest[0], rest[1]], [rest[1], rest[2]], [23, 25], [25, 27], [24, 26], [26, 28]].forEach(([a, b]) => { if (ok(a, b)) rod(P(a), P(b), 20 * u, MINT); });
      if (feet) [[27, 29, 31], [28, 30, 32]].forEach(([a, h, t]) => { rod(P(a), P(h), 13 * u, MINT); rod(P(a), P(t), 13 * u, MINT); rod(P(h), P(t), 15 * u, MINT); });
      if (ok(23, 24)) { line(c, [neck, hip], MINT, 12 * u, [9 * u, 7 * u]); rod(P(23), P(24), 18 * u, MINT); [23, 24].forEach(i => joint(P(i), 11 * u, MINT)); }
      const far = ok(rest[1]); if (far) rod(P(11), P(12), 18 * u, MINT); else rod(neck, P(arm[0]), 18 * u, MINT); line(c, [neck, ear], MINT, 10 * u, [7 * u, 5 * u]);
      dot(c, ear, R, '#000'); c.beginPath(); c.arc(ear.x, ear.y, R, 0, 7); c.strokeStyle = MINT; c.lineWidth = 6 * u; c.stroke();
      const nose = P(0), a = Math.atan2(nose.y - ear.y, nose.x - ear.x); line(c, [{ x: ear.x + R * .35 * Math.cos(a), y: ear.y + R * .35 * Math.sin(a) }, { x: ear.x + R * 1.12 * Math.cos(a), y: ear.y + R * 1.12 * Math.sin(a) }], MINT, 5 * u);
      [...rest, 25, 26, 27, 28].forEach(i => { if (ok(i) && (far || i !== rest[0])) joint(P(i), 11 * u, MINT); }); c.restore(); // 另一隻手沒畫時，那一側的肩膀也不畫，不然會突出一小截
    }
    const [S, E, W] = arm; rod(P(S), P(E), 26 * u, hot); rod(P(E), P(W), 22 * u, hot); [[S, 16], [E, 16], [W, 13]].forEach(([i, r]) => joint(P(i), r * u, only ? hot : INK));
  }
  // 手肘角度的弧線和數字。std 是標準動作這時候的角度，寫在下面
  function elbow(c, p, arm, deg, u, box, std) {
    const [S, E, W] = arm, a1 = Math.atan2(p[S].y - p[E].y, p[S].x - p[E].x), a2 = Math.atan2(p[W].y - p[E].y, p[W].x - p[E].x); let d = a2 - a1; d = Math.atan2(Math.sin(d), Math.cos(d));
    c.beginPath(); c.arc(p[E].x, p[E].y, 40 * u, a1, a1 + d, d < 0); c.strokeStyle = GOLD; c.lineWidth = 5 * u; c.lineCap = 'round'; c.stroke();
    const lx = Math.min(box.x + box.w - 70 * u, Math.max(box.x + 70 * u, p[E].x)), ly = Math.min(box.y + box.h - (std ? 64 : 20) * u, p[E].y + 78 * u);
    tag(c, Math.round(deg) + '°', lx, ly, 46 * u, GOLD); if (std) tag(c, T('標準 {0}°', Math.round(std.a)), Math.min(box.x + box.w - 90 * u, Math.max(box.x + 90 * u, lx)), ly + 44 * u, 34 * u, '#fff');
  }
  const tag = (c, s, x, y, size, col) => { c.font = `700 ${size}px ${font()}`; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = size * .18; c.strokeStyle = DARK; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); };
  // 身體重心：黑白相間的圓，加一條直直往下的線。gy 是地面，col 是第幾鏢的顏色
  function weight(c, p, gy, u, col) {
    const R = 17 * u, foot = { x: p.x, y: gy }; line(c, [p, foot], DARK, 9 * u); line(c, [p, foot], col, 5 * u, [13 * u, 8 * u]); line(c, [{ x: p.x - 20 * u, y: gy }, { x: p.x + 20 * u, y: gy }], DARK, 11 * u); line(c, [{ x: p.x - 20 * u, y: gy }, { x: p.x + 20 * u, y: gy }], col, 6 * u);
    dot(c, p, R * 1.28, col); dot(c, p, R, DARK); c.fillStyle = INK; [0, Math.PI].forEach(a => { c.beginPath(); c.moveTo(p.x, p.y); c.arc(p.x, p.y, R, a, a + Math.PI / 2); c.closePath(); c.fill(); });
  }
  const floor = (st, cm) => st.ground + 2 / cm; // 腳跟、腳尖的偵測點在腳踝下方、鞋底上面約 2 公分
  // 側面看的鞋子：a 腳跟、b 腳尖。側身站時腳尖朝著鏡頭，前後不到 min，就畫成正面看的樣子
  function shoe(c, a, b, y, h, min, fill, st) {
    const X = r => a + (b - a) * r, m = (a + b) / 2, r = min / 2; c.beginPath();
    if (Math.abs(b - a) < min) { c.moveTo(m - r, y); c.lineTo(m + r, y); c.quadraticCurveTo(m + r * 1.15, y - h * .85, m, y - h); c.quadraticCurveTo(m - r * 1.15, y - h * .85, m - r, y); }
    else { c.moveTo(X(0), y); c.lineTo(X(1), y); c.quadraticCurveTo(X(1.05), y - h * .42, X(.86), y - h * .5); c.quadraticCurveTo(X(.6), y - h * .62, X(.46), y - h); c.lineTo(X(.04), y - h); c.quadraticCurveTo(X(-.05), y - h * .4, X(0), y); }
    c.closePath(); c.fillStyle = fill; c.fill(); c.strokeStyle = st; c.lineWidth = Math.max(2, h * .06); c.setLineDash([]); c.stroke();
  }
  // 每一鏢一排：兩隻腳踩在哪裡，重心落在哪裡。○ 是架鏢、● 是放鏢。fs 是字的大小，col 是左邊名字的寬度
  function stances(c, ms, x, y, w, rowH, fs, col) {
    const cs = ms.map(m => m.com); if (cs.some(q => !q)) return y; const d = ms[0].dir, xs = cs.flatMap(q => [q.st.front, q.st.rear].flatMap(f => [f.heel.x, f.toe.x]).concat(q.set.x, q.rel.x)), x0 = Math.min(...xs), x1 = Math.max(...xs), L = x + col, W = w - col, k = W * .9 / (x1 - x0), X = v => L + W * .05 + (v - x0) * k, r = rowH * .075;
    text(c, T(d < 0 ? '← 往鏢靶' : '往鏢靶 →'), d < 0 ? L : x + w, y + fs, fs * .92, GOLD, d < 0 ? 'left' : 'right', 600, W * .42); text(c, T('○ 架鏢　● 放鏢'), d < 0 ? x + w : L, y + fs, fs * .85, DIM, d < 0 ? 'right' : 'left', 500, W * .54); y += fs * 1.5;
    cs.forEach((q, i) => {
      const yy = y + i * rowH, gy = yy + rowH * .86, h = rowH * .24, foot = (f, a, b) => shoe(c, X(f.heel.x), X(f.toe.x), gy, h, 11 / ms[i].cm * k, a, b), n = Math.round(Math.abs(q.move)); line(c, [{ x: L, y: gy }, { x: x + w, y: gy }], OFF, 3); foot(q.st.rear, '#3a3018', DIM); foot(q.st.front, '#5c4d2b', INK);
      text(c, nth(i), x, yy + rowH * .42, fs * 1.08, INK, 'left', 600, col - 12); text(c, n < 2 ? T('幾乎沒動') : T(q.move > 0 ? '往前 {0} 公分' : '往後 {0} 公分', n), x, yy + rowH * .42 + fs * 1.3, fs, DIM, 'left', 500, col - 12);
      const a = { x: X(q.set.x), y: yy + rowH * .14 }, b = { x: X(q.rel.x), y: yy + rowH * .36 }; line(c, [a, { x: a.x, y: gy }], COL[i], 3, [7, 6]); line(c, [b, { x: b.x, y: gy }], '#000', 7); line(c, [b, { x: b.x, y: gy }], COL[i], 4); dot(c, a, r, DARK); c.beginPath(); c.arc(a.x, a.y, r, 0, 7); c.strokeStyle = COL[i]; c.lineWidth = r * .42; c.stroke(); dot(c, b, r * 1.15, COL[i], '#fff');
    });
    return y + cs.length * rowH;
  }
  // 全身畫面加重心線：三鏢的線疊在同一張畫面上，看站的位置一不一樣。k 是用第幾鏢的畫面
  function standing(c, img, throws, ms, k, crop, box) {
    const th = throws[k], q = box.w / crop.w, m = p => ({ x: box.x + (p.x - crop.x) * q, y: box.y + (p.y - crop.y) * q, v: p.v }), u = box.h / 800, b = th.frames[th.idx.set].m.map(m); c.drawImage(img, box.x, box.y, box.w, box.h); body(c, b, th.side, u, true);
    const arm = Darts.ARM[th.side], a = arm.map(i => m(th.frames[th.idx.set].s[i])); line(c, a, MINT, 3 * u); ms.forEach((e, i) => { if (i !== k) weight(c, m(e.com.set), m({ x: 0, y: floor(e.com.st, e.cm) }).y, u, COL[i]); }); weight(c, m(ms[k].com.set), m({ x: 0, y: floor(ms[k].com.st, ms[k].cm) }).y, u, COL[k]);
  }
  // 真人畫面上的身體骨架：半透明細線。一次畫完，線交接的地方才不會變亮。照不到的部位（v 是 0）不畫
  function body(c, b, side, u, feet) {
    const other = Darts.ARM[side === 'R' ? 'L' : 'R']; c.globalAlpha = .55; c.strokeStyle = MINT; c.lineWidth = 3 * u; c.lineCap = 'round'; c.beginPath();
    [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [other[0], other[1]], [other[1], other[2]], ...(feet ? [[27, 29], [29, 31], [31, 27], [28, 30], [30, 32], [32, 28]] : [])].forEach(([g, h]) => { if (b[g].v > .5 && b[h].v > .5) { c.moveTo(b[g].x, b[g].y); c.lineTo(b[h].x, b[h].y); } }); c.stroke(); c.globalAlpha = 1;
  }
  // ── 和標準動作比 ──
  // 手臂的三個點：從肩膀 o 出發，照手肘角度 a、上臂角度 u 畫。ua、fa 是上臂、前臂在畫面上的長度，d 是往哪邊丟
  const limb = (o, q, ua, fa, d) => { const u = q.u * Math.PI / 180, g = u + Math.PI - q.a * Math.PI / 180, e = { x: o.x + d * ua * Math.cos(u), y: o.y - ua * Math.sin(u) }; return [o, e, { x: e.x + d * fa * Math.cos(g), y: e.y - fa * Math.sin(g) }]; };
  // 標準動作的影子：從自己的肩膀畫出去，角度照標準，手臂長度用自己的。回傳標準動作這時候的角度
  // 放鏢比不準時（dpf 是自己這一鏢在放鏢時一格差幾度），前揮之後就不寫數字
  function ghost(c, o, th, t, std, k, d, dpf) { const n = Darts.progress(th, t), q = Darts.pose(std, n); if (!q) return null; c.globalAlpha = .45; line(c, limb(o, q, th.L.ua * k, th.L.fa * k, d), '#fff', th.fore * k * .34); c.globalAlpha = 1; return n <= (Math.max(std.dpf, dpf) > Darts.COARSE ? 1 : 2) ? q : null; }
  // 架鏢、回拉、放鏢各一格：白色粗線是標準動作，細線是每一鏢。cs 沒有給就只畫標準動作。rel 是放鏢能比到什麼程度（Darts.versus）
  function moments(c, std, cs, x, y, w, d, rel) {
    const none = rel === 'none', blur = v => v.dpf > (rel === 'fine' ? Darts.FINE : Darts.COARSE); // blur：其他鏢看得清楚、只有這一鏢看不清楚，放鏢那格就不畫它
    // 三格用同一個比例，手肘抬得多高都放得下
    const W = (w - 20) / 3, H = cs ? 312 : 262, at0 = i => [std, ...(cs || [])].flatMap(v => limb({ x: 0, y: 0 }, { a: v.a[i], u: v.u[i] }, 28, 25, 1)), pts = [0, Darts.PER, ...(none ? [] : [2 * Darts.PER])].flatMap(at0), [x0, x1, y0, y1] = [Math.min(...pts.map(p => p.x)), Math.max(...pts.map(p => p.x)), Math.min(...pts.map(p => p.y)), Math.max(...pts.map(p => p.y))], k = Math.min((W - 48) / (x1 - x0), (H - (cs ? 186 : 128)) / (y1 - y0)), side = (W - (x1 - x0) * k) / 2 - x0 * k;
    [['架鏢', 0], ['回拉', Darts.PER], ['放鏢', 2 * Darts.PER]].forEach(([n, i], j) => {
      const X = x + j * (W + 10), o = { x: d > 0 ? X + side : X + W - side, y: y + 70 - y0 * k }, at = v => ({ a: v.a[i], u: v.u[i] }), arm = v => limb(o, at(v), 28 * k, 25 * k, d); c.fillStyle = '#00000059'; c.beginPath(); c.roundRect(X, y, W, H, 14); c.fill(); text(c, T(j === 2 && rel === 'coarse' ? '放鏢（粗看）' : n), X + W / 2, y + 42, 34, GOLD, 'center', 700, W - 12);
      if (none && j === 2) return text(c, T('格數太少，不比'), X + W / 2, y + H / 2 + 14, 30, DIM, 'center', 600, W - 16);
      c.globalAlpha = cs ? .5 : .85; line(c, arm(std), '#fff', 24); c.globalAlpha = 1; (cs || []).forEach((v, z) => { if (j === 2 && blur(v)) return; const l = arm(v); line(c, l, '#000', 11); line(c, l, COL[z], 6); l.slice(1).forEach(q => dot(c, q, 7, COL[z], '#000')); }); dot(c, o, 11, INK, '#000');
      text(c, cs ? T('標準 {0}°', Math.round(std.a[i])) : Math.round(std.a[i]) + '°', X + W / 2, y + H - (cs ? 60 : 18), 34, INK, 'center', 700, W - 12); (cs || []).forEach((v, z) => text(c, j === 2 && blur(v) ? '–' : Math.round(v.a[i]) + '°', X + W * (.5 + (z - (cs.length - 1) / 2) * .325), y + H - 17, 29, COL[z], 'center', 700));
    }); return y + H;
  }
  // 比較圖：上面是圖例和三個時間點，下面是整個動作的手肘角度變化，白色帶狀是量測誤差。寬度以 680 設計，高度固定是寬度的 712/680 倍
  const VS = 712 / 680;
  function versus(c, v, x, y, w, d) {
    const z = w / 680; c.save(); c.translate(x, y); c.scale(z, z); const std = v.std, n = v.rough ? Darts.PER : 2 * Darts.PER; let lx = 0; [['標準動作', '#fff', 13], ...v.cs.map((_, i) => [i, COL[i], 6])].forEach(([s, col, wd]) => { const t = typeof s === 'number' ? nth(s) : T(s); line(c, [{ x: lx + 8, y: 20 }, { x: lx + 34, y: 20 }], col, wd); text(c, t, lx + 48, 31, 30, INK, 'left', 600, 170); lx += 48 + Math.min(170, c.measureText(t).width) + 20; });
    let q = moments(c, std, v.cs, 0, 52, 680, d, v.rel) + 48; text(c, T(v.rough ? '架鏢到回拉的手肘角度' : '整個動作的手肘角度'), 0, q, 32, GOLD, 'left', 700, 680); q += 20;
    const all = [std, ...v.cs].flatMap(e => e.a.slice(0, n + 1)), lo = Math.min(...all) - 7, hi = Math.max(...all) + 7, h = 230, X = i => 74 + 598 * i / n, Y = a => q + h * (1 - (a - lo) / (hi - lo)), pts = e => e.a.slice(0, (e.dpf > Darts.FINE ? Darts.PER : n) + 1).map((a, i) => ({ x: X(i), y: Y(a) })); // 一般速度的那一鏢，前揮只有幾格，只畫到回拉
    const st = hi - lo > 60 ? 30 : 10; for (let a = Math.ceil(lo / st) * st; a < hi; a += st) { line(c, [{ x: 74, y: Y(a) }, { x: 672, y: Y(a) }], '#4b3f26', 2); text(c, a + '°', 64, Y(a) + 10, 28, DIM, 'right', 500); }
    [['架鏢', 0, 'left'], ['回拉', Darts.PER, v.rough ? 'right' : 'center'], ['放鏢', 2 * Darts.PER, 'right']].forEach(([s, i, al]) => { if (i > n) return; line(c, [{ x: X(i), y: q }, { x: X(i), y: q + h }], '#4b3f26', 2); text(c, T(s), X(i), q + h + 36, 30, DIM, al, 500, 190); });
    c.fillStyle = '#ffffff30'; c.beginPath(); const b = pts(std), e = Darts.ERR / (hi - lo) * h; b.forEach((o, i) => c[i ? 'lineTo' : 'moveTo'](o.x, o.y - e)); [...b].reverse().forEach(o => c.lineTo(o.x, o.y + e)); c.fill(); line(c, b, '#fff', 6); v.cs.forEach((o, i) => line(c, pts(o), COL[i], 4)); c.restore(); return y + w * VS;
  }
  // 影片片尾的比較頁：比較圖加說明，寬 720。英文、日文比較長，放不下（超過 y1）就把字縮小
  function versusPage(c, v, notes, d, y1 = 1205) {
    let y = versus(c, v, 80, 168, 560, d) + 32, s = 25; const all = s => notes.map(n => wrap(c, n.t, s, 664)), high = s => all(s).reduce((h, l) => h + s * (1.76 + 1.24 * l.length), 0); while (s > 16 && y + high(s) > y1) s--;
    all(s).forEach((l, i) => { text(c, notes[i].h, 28, y, s, GOLD, 'left', 700, 664); y += s * 1.28; l.forEach(r => { text(c, r, 28, y, s, INK, 'left', 500); y += s * 1.24; }); y += s * .48; }); return s;
  }
  // 出手的一格。img 沒有給就是黑底骨架；crop 是影片中的範圍，box 是畫在 canvas 上的位置；past 是前面幾鏢的軌跡，std 是標準動作
  // 黑底用固定骨長的骨架（r、rt）；有真人畫面時，投擲手貼著真人（s、tr），身體用平滑過的位置（m）
  function frame(c, img, th, i, crop, box, color, parts = ['w'], past = [], std = null) {
    const k = box.w / crop.w, m = p => ({ x: box.x + (p.x - crop.x) * k, y: box.y + (p.y - crop.y) * k, v: p.v }), f = th.frames[i], arm = Darts.ARM[th.side], [S, E, W] = arm, { set, rel } = th.idx, show = arms(parts), com = parts.includes('c') && th.feet && Darts.measure(th);
    c.save(); c.beginPath(); c.roundRect(box.x, box.y, box.w, box.h, img ? 14 : 0); c.clip(); c.fillStyle = '#000'; c.fillRect(box.x, box.y, box.w, box.h);
    const u = img ? Math.max(box.h / 800, box.w / 1100) : th.fore * k / 125, p = (img ? f.s : f.r).map(m), b = f.m.map(m), tr = img ? 'tr' : 'rt';
    const m0 = std && parts.includes('m') ? Darts.measure(th) : null; let mark = null; if (img) { c.drawImage(img, box.x, box.y, box.w, box.h); body(c, b, th.side, u, com); } if (m0) mark = ghost(c, p[S], th, f.t, std, k, m0.dir, m0.dpf);
    if (!img) mech(c, f.r, m, th.side, u, MINT, false, com);
    if (com) weight(c, m(f.c), m({ x: 0, y: floor(com.com.st, com.cm) }).y, img ? u : u * 1.1, color);
    const w = (img ? 7 : 6) * u;
    past.forEach(q => { c.globalAlpha = .45; show.forEach(a => trace(c, q.paths[a].map(m), a, q.color, w * .7)); c.globalAlpha = 1; });
    if (i >= set) show.forEach(a => { trace(c, th.frames.slice(set, Math.min(i, rel) + 1).map(q => m(q[tr][a])), a, color, w); if (i >= rel) dot(c, m(th.frames[rel][tr][a]), (a === 'w' ? 9 : 7) * u, color, '#fff'); });
    if (parts.includes('d') && th.fly?.ok && i > rel) line(c, th.fly.curve.filter(q => q.t <= f.t).map(m), color, 4 * u);
    if (img) { line(c, [p[S], p[E], p[W]], '#fff', 8 * u); line(c, [p[S], p[E], p[W]], MINT, 3 * u); [S, E, W].forEach(q => dot(c, p[q], 9 * u, DARK, '#fff')); }
    elbow(c, p, arm, f.a, u, box, mark); c.restore();
  }
  // 一支鏢：p 是重心，g 是鏢頭往上幾度，dir 是飛行方向（-1 往左）
  function dart(c, p, g, dir, len, col) {
    const a = g * Math.PI / 180, nx = dir * Math.cos(a), ny = -Math.sin(a), at = (r, s = 0) => ({ x: p.x + nx * len * r - ny * len * s, y: p.y + ny * len * r + nx * len * s }), tail = at(-.4), fin = [at(-.5, .13), at(-.2, .015), at(-.2, -.015), at(-.5, -.13), at(-.44)];
    line(c, [at(.5), tail], '#000', len * .1); line(c, [at(.32), at(-.02)], '#000', len * .13); line(c, [at(.5), tail], INK, len * .035); line(c, [at(.32), at(-.02)], DIM, len * .075);
    c.beginPath(); fin.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath(); c.lineJoin = 'round'; c.strokeStyle = '#000'; c.lineWidth = len * .05; c.stroke(); c.fillStyle = col; c.fill();
  }
  // 飛行畫面：第 k 鏢飛到第 j 個取樣點；reg 是影片中的範圍
  function flight(c, img, throws, k, j, reg, box) {
    const q = box.w / reg.w, m = p => ({ x: box.x + (p.x - reg.x) * q, y: box.y + (p.y - reg.y) * q, v: p.v }), u = box.w / 720, th = throws[k], fl = th.fly, p = fl.pts[j];
    c.save(); c.beginPath(); c.roundRect(box.x, box.y, box.w, box.h, img ? 14 : 0); c.clip(); c.fillStyle = '#000'; c.fillRect(box.x, box.y, box.w, box.h);
    if (img) c.drawImage(img, box.x, box.y, box.w, box.h); else mech(c, at(th, p.t).r, m, th.side, th.fore * q / 125);
    throws.forEach((t, i) => { if (i < k && t.fly?.ok) { c.globalAlpha = .55; line(c, t.fly.curve.map(m), COL[i], 3 * u); c.globalAlpha = 1; } });
    const now = fl.curve.filter(e => e.t <= p.t).map(m); line(c, now, '#000', 7 * u); line(c, now, COL[k], 4 * u); dart(c, m(p), p.g, fl.dir, Math.max(54 * u, .17 * fl.S * q), COL[k]); c.restore();
  }
  const at = (th, t) => th.frames.reduce((b, f) => Math.abs(f.t - t) < Math.abs(b.t - t) ? f : b);
  // 鏢身和飛行方向的大圖示
  function gauge(c, x, y, w, rel, dir, col) {
    const h = w / 2; line(c, [{ x: x - h, y }, { x: x + h, y }], OFF, 3, [12, 9]); line(c, [{ x: x + dir * (h - 16), y: y - 11 }, { x: x + dir * h, y }, { x: x + dir * (h - 16), y: y + 11 }], OFF, 3);
    dart(c, { x, y }, rel, dir, w * .62, col);
  }
  const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) + '°';
  // 每一鏢一排，從離手到上靶的鏢身角度。N 是一排畫幾支，fs 是字的大小，col 是左邊名字的寬度
  function strip(c, throws, x, y, w, rowH, N = 7, fs = 23, col = 96) {
    const fl = throws.map((t, i) => [t.fly, i]).filter(([f]) => f?.ok); if (!fl.length) return y; const dir = fl[0][0].dir, step = (w - col) / N;
    fl.forEach(([f, i], r) => {
      const yy = y + r * rowH, cy = yy + rowH * .33; text(c, nth(i), x, yy + rowH * .33 + fs * .36, fs * 1.08, INK, 'left', 600, col - 8);
      for (let n = 0; n < N; n++) {
        const a = f.pts[Math.round(n * (f.pts.length - 1) / (N - 1))], cx = dir < 0 ? x + w - (n + .5) * step : x + col + (n + .5) * step;
        line(c, [{ x: cx - step * .44, y: cy }, { x: cx + step * .44, y: cy }], OFF, 2, [6, 5]); dart(c, { x: cx, y: cy }, a.rel, dir, Math.min(step * .74, rowH), COL[i]); text(c, signed(Math.round(a.rel)), cx, yy + rowH * .93, fs, DIM, 'center', 500);
      }
    });
    return y + fl.length * rowH;
  }
  // 三鏢的飛行弧線疊在一起
  function arcs(c, throws, box) {
    const fs = throws.map((t, i) => [t.fly, i]).filter(([f]) => f?.ok); if (!fs.length) return; const all = fs.flatMap(([f]) => f.curve), x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x)), y0 = Math.min(...all.map(p => p.y)), y1 = Math.max(...all.map(p => p.y));
    const k = Math.min(box.w * .94 / (x1 - x0 || 1), box.h * .8 / (y1 - y0 || 1)), ox = box.x + (box.w - (x1 - x0) * k) / 2, oy = box.y + (box.h - (y1 - y0) * k) / 2, m = p => ({ x: ox + (p.x - x0) * k, y: oy + (p.y - y0) * k }), z = box.w / 720;
    fs.forEach(([f, i]) => { line(c, f.curve.map(m), COL[i], 5 * z); const e = f.pts[f.pts.length - 1]; dart(c, m(e), e.g, f.dir, 62 * z, COL[i]); dot(c, m(f.curve[0]), 6 * z, COL[i], '#fff'); });
  }
  function phase(th, i) { const { set, tb, rel } = th.idx; return T(i <= set ? '架鏢、瞄準' : i <= tb ? '回拉' : i < rel ? '前揮' : i === rel ? '放鏢' : '順勢伸直'); }
  function paths(c, ms, box, prog = 1, parts = ['w']) {
    const show = arms(parts); if (!show.length) return;
    const all = ms.flatMap(m => show.flatMap(a => m.paths[a])), x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x)), y0 = Math.min(...all.map(p => p.y)), y1 = Math.max(...all.map(p => p.y));
    const pad = .16, k = Math.min(box.w * (1 - 2 * pad) / (x1 - x0 || 1), box.h * (1 - 2 * pad) / (y1 - y0 || 1)), ox = box.x + (box.w - (x1 - x0) * k) / 2, oy = box.y + (box.h - (y1 - y0) * k) / 2;
    const m = p => ({ x: ox + (p.x - x0) * k, y: oy + (p.y - y0) * k }), z = box.w / 720;
    ms.forEach((q, i) => show.forEach(a => { const src = q.paths[a], pts = src.slice(0, Math.max(2, Math.ceil(src.length * prog))).map(m); c.globalAlpha = .9; trace(c, pts, a, COL[i], 7 * z); c.globalAlpha = 1; dot(c, m(src[0]), 8 * z, null, COL[i]); if (prog >= 1) dot(c, m(src[src.length - 1]), 11 * z, COL[i], '#fff'); }));
    const d = ms[0].dir; text(c, T(d < 0 ? '← 往鏢靶' : '往鏢靶 →'), d < 0 ? box.x : box.x + box.w, box.y + 24 * z, 23 * z, GOLD, d < 0 ? 'left' : 'right');
    text(c, T('○ 架鏢　● 放鏢'), d < 0 ? box.x + box.w : box.x, box.y + 24 * z, 21 * z, DIM, d < 0 ? 'right' : 'left', 500);
    if (show.length > 1) legend(c, show, box.x, box.y + box.h - 6 * z, z); else text(c, T(NAME[show[0]]), box.x, box.y + box.h - 6 * z, 21 * z, DIM, 'left', 500);
  }
  function legend(c, show, x, y, z) { show.forEach(a => { trace(c, [{ x: x + 4 * z, y: y - 7 * z }, { x: x + 56 * z, y: y - 7 * z }], a, INK, 6 * z); text(c, T(NAME[a]), x + 68 * z, y, 21 * z, DIM, 'left', 500); x += 68 * z + c.measureText(T(NAME[a])).width + 30 * z; }); }
  function table(c, ms, x, y, w) {
    const z = w / 664, cx = [.42, .65, .88].map(f => x + w * f); ['架鏢', '回拉', '放鏢'].forEach((s, i) => text(c, T(s), cx[i], y, 23 * z, GOLD, 'center', 600, 150 * z)); text(c, T('手肘角度（估算）'), x, y, 21 * z, DIM, 'left', 500, 185 * z);
    ms.forEach((m, i) => { const yy = y + (50 + i * 52) * z; dot(c, { x: x + 10 * z, y: yy - 11 * z }, 9 * z, COL[i]); text(c, nth(i), x + 32 * z, yy, 27 * z); ['set', 'tb', 'rel'].forEach((q, j) => text(c, Math.round(m.ang[q]) + '°', cx[j], yy, 34 * z, INK, 'center', 700)); });
  }
  // 比較圖：依勾選的項目決定要畫哪些區塊，高度跟著變
  function compare(cv, ms, notes, parts, throws, v) {
    const w = cv.width, arm = arms(parts).length > 0, fly = parts.includes('d') && throws.some(t => t.fly?.ok), flyN = throws.filter(t => t.fly?.ok).length, com = parts.includes('c') && ms.every(m => m.com), vs = parts.includes('m') && v, rows = notes.slice(0, 4);
    const yT = arm ? 815 : 290, yN = yT + 131 + ms.length * 52, yV = yN + rows.length * 52 + 10, yC = yV + (vs ? 80 + (w - 84) * VS : 0), yF = yC + (com ? 130 + ms.length * 150 : 0), H = Math.max(1350, yF + (fly ? 350 + flyN * 128 : 0) + 75); cv.height = H;
    const c = cv.getContext('2d'); bg(c, w, H); head(c, w, arm ? title(ms.length) : T(vs ? '和標準動作比較' : fly ? '飛鏢飛行' : '身體重心')); paths(c, ms, { x: 42, y: 245, w: w - 84, h: 500 }, 1, parts); table(c, ms, 42, yT, w - 84);
    const zh = window.I18N?.lang === 'zh', x2 = zh ? 380 : 500; rows.forEach((n, i) => { const y = yN + i * 52; text(c, n.ok ? '✓' : '!', 58, y, 32, n.ok ? MINT : GOLD, 'center', 700); text(c, n.h, 92, y, 30, INK, 'left', 600, x2 - 108); text(c, n.s, x2, y, 25, DIM, 'left', 500, w - 42 - x2); });
    if (vs) { text(c, T('和標準動作比較'), 42, yV + 44, 34, GOLD); versus(c, v, 42, yV + 72, w - 84, ms[0].dir); }
    if (com) { text(c, T('身體重心'), 42, yC + 44, 34, GOLD); stances(c, ms, 42, yC + 62, w - 84, 150, 30, 230); }
    if (fly) {
      let y = yF + 44; text(c, T('飛鏢飛行'), 42, y, 34, GOLD); text(c, T('虛線是飛行方向，數字是鏢頭高或低幾度'), w - 42, y, 24, DIM, 'right', 500, 640); arcs(c, throws, { x: 42, y: y + 20, w: w - 84, h: 230 }); y += 268;
      strip(c, throws, 42, y, w - 84, 128, 7, 30, 160); // 判讀結果寫在每一排的名字下面
      throws.filter(t => t.fly?.ok).forEach((t, i) => text(c, T(FLY[t.fly.cls.kind]), 42, y + i * 128 + 104, 28, GOLD, 'left', 600, 156));
    }
    text(c, T('側面 2D 估算，公分以前臂 25 公分換算'), 42, H - 25, 20, DIM, 'left', 500);
  }
  const FLY = { front: '翹鏢翼', 'front-': '輕微翹鏢翼', 'front?': '翹鏢翼', back: '翹鏢頭', straight: '順向飛行', 'straight?': '看不清楚', unsure: '看不清楚' };
  return { COL, GOLD, INK, DIM, OFF, FLY, bg, head, headDark, brand, frame, flight, gauge, strip, arcs, stances, standing, moments, versus, versusPage, mech, phase, paths, table, compare, text, dot, line, trace, many, title, nth, arms, at, signed };
})();
