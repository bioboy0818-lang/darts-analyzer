const Draw = (() => {
  const COL = ['#ff4d4d', '#4a9bff', '#ffd92e'], GOLD = '#e0b04c', MINT = '#8fe6c4', INK = '#f7f2e6', DIM = '#c3b796';
  const F = '-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';
  const text = (c, s, x, y, size, col = INK, al = 'left', w = 600) => { c.font = `${w} ${size}px ${F}`; c.fillStyle = col; c.textAlign = al; c.fillText(s, x, y); };
  const line = (c, pts, col, w) => { if (pts.length < 2) return; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.stroke(); };
  const dot = (c, p, r, fill, st) => { c.beginPath(); c.arc(p.x, p.y, r, 0, 7); if (fill) { c.fillStyle = fill; c.fill(); } if (st) { c.strokeStyle = st; c.lineWidth = r * .45; c.stroke(); } };
  function bg(c, w, h) { const g = c.createLinearGradient(0, 0, w * .4, h); g.addColorStop(0, '#1b160d'); g.addColorStop(.45, '#33280f'); g.addColorStop(1, '#0f1a17'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
  function head(c, w, sub) {
    const k = w / 720; c.strokeStyle = MINT; c.lineWidth = 1.5 * k; c.beginPath(); c.roundRect(28 * k, 24 * k, 190 * k, 34 * k, 17 * k); c.stroke();
    text(c, 'MILU DARTS LAB', 123 * k, 47 * k, 17 * k, MINT, 'center'); text(c, '咪路老師的飛鏢記錄', w - 28 * k, 47 * k, 18 * k, DIM, 'right', 500);
    text(c, '飛鏢出手動作分析', 28 * k, 104 * k, 40 * k, INK, 'left', 700); if (sub) text(c, sub, 28 * k, 142 * k, 25 * k, GOLD);
  }
  // 影片畫面＋骨架；box 為畫在 canvas 上的位置，crop 為影片中的範圍
  function frame(c, img, th, i, crop, box, color, past = []) {
    const k = box.w / crop.w, m = p => ({ x: box.x + (p.x - crop.x) * k, y: box.y + (p.y - crop.y) * k });
    c.save(); c.beginPath(); c.roundRect(box.x, box.y, box.w, box.h, 14); c.clip();
    c.fillStyle = '#000'; c.fillRect(box.x, box.y, box.w, box.h); c.drawImage(img, box.x, box.y, box.w, box.h);
    const u = Math.max(box.h / 800, box.w / 1100), p = th.frames[i].s.map(m), [S, E, W] = Darts.ARM[th.side];
    const other = Darts.ARM[th.side === 'R' ? 'L' : 'R'];
    c.globalAlpha = .55; line(c, other.map(q => p[q]), MINT, 3 * u);
    line(c, [p[11], p[12], p[24], p[23], p[11]], MINT, 3 * u); [[24, 26, 28], [23, 25, 27]].forEach(l => line(c, l.map(q => p[q]), MINT, 3 * u)); c.globalAlpha = 1;
    past.forEach(q => { c.globalAlpha = .45; line(c, q.path.map(m), q.color, 4 * u); c.globalAlpha = 1; });
    const { set, rel } = th.idx;
    if (i >= set) { line(c, th.frames.slice(set, Math.min(i, rel) + 1).map(q => m(q.w)), color, 7 * u); if (i >= rel) dot(c, m(th.frames[rel].w), 9 * u, color, '#fff'); }
    line(c, [p[S], p[E], p[W]], '#fff', 8 * u); line(c, [p[S], p[E], p[W]], MINT, 3 * u); [S, E, W].forEach(q => dot(c, p[q], 9 * u, '#14110b', '#fff'));
    const a1 = Math.atan2(p[S].y - p[E].y, p[S].x - p[E].x), a2 = Math.atan2(p[W].y - p[E].y, p[W].x - p[E].x); let d = a2 - a1; d = Math.atan2(Math.sin(d), Math.cos(d));
    c.beginPath(); c.arc(p[E].x, p[E].y, 40 * u, a1, a1 + d, d < 0); c.strokeStyle = GOLD; c.lineWidth = 5 * u; c.stroke();
    const lx = Math.min(box.x + box.w - 70 * u, Math.max(box.x + 70 * u, p[E].x)), ly = Math.min(box.y + box.h - 20 * u, p[E].y + 74 * u), s = Math.round(th.frames[i].a) + '°';
    c.font = `700 ${46 * u}px ${F}`; c.textAlign = 'center'; c.lineWidth = 8 * u; c.strokeStyle = '#14110b'; c.strokeText(s, lx, ly); c.fillStyle = GOLD; c.fillText(s, lx, ly);
    c.restore();
  }
  function phase(th, i) { const { set, tb, rel } = th.idx; return i <= set ? '架鏢、瞄準' : i <= tb ? '回拉' : i < rel ? '前揮' : i === rel ? '放鏢' : '順勢伸直'; }
  function paths(c, ms, box, prog = 1) {
    const all = ms.flatMap(m => m.path); const x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x)), y0 = Math.min(...all.map(p => p.y)), y1 = Math.max(...all.map(p => p.y));
    const pad = .16, k = Math.min(box.w * (1 - 2 * pad) / (x1 - x0 || 1), box.h * (1 - 2 * pad) / (y1 - y0 || 1)), ox = box.x + (box.w - (x1 - x0) * k) / 2, oy = box.y + (box.h - (y1 - y0) * k) / 2;
    const m = p => ({ x: ox + (p.x - x0) * k, y: oy + (p.y - y0) * k }), z = box.w / 720;
    ms.forEach((q, i) => { const pts = q.path.slice(0, Math.max(2, Math.ceil(q.path.length * prog))).map(m); c.globalAlpha = .9; line(c, pts, COL[i], 7 * z); c.globalAlpha = 1; dot(c, m(q.path[0]), 8 * z, null, COL[i]); if (prog >= 1) dot(c, m(q.relW), 11 * z, COL[i], '#fff'); });
    const d = ms[0].dir; text(c, d < 0 ? '← 往鏢靶' : '往鏢靶 →', d < 0 ? box.x : box.x + box.w, box.y + 24 * z, 23 * z, GOLD, d < 0 ? 'left' : 'right');
    text(c, '○ 架鏢　● 放鏢', d < 0 ? box.x + box.w : box.x, box.y + 24 * z, 21 * z, DIM, d < 0 ? 'right' : 'left', 500);
  }
  function table(c, ms, x, y, w) {
    const z = w / 664, cx = [.42, .65, .88].map(f => x + w * f); ['架鏢', '回拉', '放鏢'].forEach((s, i) => text(c, s, cx[i], y, 23 * z, GOLD, 'center')); text(c, '手肘角度（估算）', x, y, 21 * z, DIM, 'left', 500);
    ms.forEach((m, i) => { const yy = y + (50 + i * 52) * z; dot(c, { x: x + 10 * z, y: yy - 11 * z }, 9 * z, COL[i]); text(c, `第 ${i + 1} 鏢`, x + 32 * z, yy, 27 * z); ['set', 'tb', 'rel'].forEach((q, j) => text(c, Math.round(m.ang[q]) + '°', cx[j], yy, 34 * z, INK, 'center', 700)); });
  }
  const many = n => n === 3 ? '三鏢' : n === 2 ? '兩鏢' : '這一鏢';
  function compare(cv, ms, notes) {
    const c = cv.getContext('2d'), w = cv.width; bg(c, w, cv.height); head(c, w, many(ms.length) + '手腕軌跡：架鏢 → 放鏢');
    paths(c, ms, { x: 42, y: 245, w: w - 84, h: 500 }); table(c, ms, 42, 815, w - 84);
    let y = 1102; notes.slice(0, 4).forEach(n => { text(c, n.ok ? '✓' : '!', 58, y, 32, n.ok ? MINT : GOLD, 'center', 700); text(c, n.h, 92, y, 30); text(c, n.s, 380, y, 25, DIM, 'left', 500); y += 52; });
    text(c, '側面 2D 估算，公分以前臂 25 公分換算', 42, 1325, 20, DIM, 'left', 500);
  }
  return { COL, GOLD, INK, DIM, bg, head, frame, phase, paths, table, compare, text, dot, many };
})();
