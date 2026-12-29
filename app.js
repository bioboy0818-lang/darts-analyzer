{
const VER = '1.4.0', CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODEL = m => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${m}/float16/1/pose_landmarker_${m}.task`;
const $ = id => document.getElementById(id), show = (...ids) => ['start', 'work', 'fail', 'review'].forEach(s => $(s).hidden = !ids.includes(s));
const wait = ms => new Promise(r => setTimeout(r, ms));
let detector, detKind, job = 0, S = null, cur = 0, ph = 'rel', busy = false, urls = [], lock = null;
class Stop extends Error {}
class Bad extends Error {}

async function getDetector() {
  const kind = $('fast').checked ? 'full' : 'heavy'; // heavy 較準，full 較快
  if (detector && detKind === kind) return detector; detector?.close(); detector = null;
  const v = await import(`${CDN}/vision_bundle.mjs`), files = await v.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
  const mk = delegate => v.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL(kind), delegate }, runningMode: 'IMAGE', numPoses: 1 });
  try { detector = await mk('GPU'); } catch { detector = await mk('CPU'); }
  detKind = kind;
  return detector;
}
const once = (el, ev, ms) => new Promise((ok, no) => {
  const t = setTimeout(() => end(no, new Bad('影片讀取太久，沒有回應。')), ms);
  const good = () => end(ok), bad = () => end(no, new Bad('這個瀏覽器打不開這支影片。請換 Safari 或 Chrome，或把影片轉成一般 MP4 再試。'));
  function end(f, x) { clearTimeout(t); el.removeEventListener(ev, good); el.removeEventListener('error', bad); f(x); }
  el.addEventListener(ev, good); el.addEventListener('error', bad);
});
// 跳到某個時間，等新畫面真的出現才回來（Safari 的 seeked 可能比畫面早）。回傳那一格的實際時間
let paintMs = 500, missed = 0;
async function seek(v, t) {
  if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return t;
  let live = true;
  const painted = v.requestVideoFrameCallback && !document.hidden ? new Promise(r => {
    const cb = (_, m) => { if (!live) return; if (Math.abs(m.mediaTime - t) < .12) r(m.mediaTime); else v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb);
  }) : null;
  const p = once(v, 'seeked', 15000); v.currentTime = t; await p;
  const mt = painted ? await Promise.race([painted, wait(paintMs).then(() => null)]) : null; live = false;
  if (painted) { if (mt === null) { if (++missed > 3) paintMs = 60; } else { missed = 0; paintMs = 500; } }
  return mt ?? t;
}
// 從 MP4／MOV 檔頭讀出每一格的時間。手機錄影的間隔不固定，自己推算會漏格或重複
async function fileFrames(file) {
  const u32 = (d, o) => d.getUint32(o), kind = (d, o) => String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3));
  let pos = 0, moov = null;
  while (pos + 16 <= file.size) {
    const d = new DataView(await file.slice(pos, pos + 16).arrayBuffer()); let n = u32(d, 0); if (n === 1) n = Number(d.getBigUint64(8)); if (n === 0) n = file.size - pos; if (n < 8) return null;
    if (kind(d, 4) === 'moov') { if (n > 5e7) return null; moov = new DataView(await file.slice(pos, pos + n).arrayBuffer()); break; } pos += n;
  }
  if (!moov) return null;
  const kids = (a, b) => { const r = []; while (a + 8 <= b) { const n = u32(moov, a); if (n < 8) break; r.push({ k: kind(moov, a + 4), a: a + 8, b: Math.min(b, a + n) }); a += n; } return r; };
  const find = (box, ...path) => path.reduce((q, k) => q && kids(q.a, q.b).find(x => x.k === k), box);
  for (const tr of kids(8, moov.byteLength).filter(x => x.k === 'trak')) {
    const md = find(tr, 'mdia'), h = md && find(md, 'hdlr'); if (!h || kind(moov, h.a + 8) !== 'vide') continue;
    const mh = find(md, 'mdhd'), st = find(md, 'minf', 'stbl', 'stts'); if (!mh || !st) return null;
    const scale = u32(moov, mh.a + (moov.getUint8(mh.a) ? 20 : 12)), pts = []; let dts = 0;
    for (let e = 0, o = st.a + 8; e < u32(moov, st.a + 4) && o + 8 <= st.b; e++, o += 8) for (let q = u32(moov, o); q > 0 && pts.length < 1e5; q--) { pts.push(dts); dts += u32(moov, o + 4); }
    const ct = find(md, 'minf', 'stbl', 'ctts');
    if (ct) for (let e = 0, o = ct.a + 8, k = 0; e < u32(moov, ct.a + 4) && o + 8 <= ct.b; e++, o += 8) for (let q = u32(moov, o); q > 0 && k < pts.length; q--) pts[k++] += moov.getInt32(o + 4);
    pts.sort((x, y) => x - y); if (pts.length < 5) return null;
    const gap = Darts.median(pts.slice(1).map((x, q) => x - pts[q])), el = find(tr, 'edts', 'elst'); let off = 0, plain = true;
    if (el) { const long = moov.getUint8(el.a), n = u32(moov, el.a + 4), sz = long ? 20 : 12, ed = []; for (let e = 0; e < n; e++) { const o = el.a + 8 + e * sz; ed.push(long ? Number(moov.getBigInt64(o + 8)) : moov.getInt32(o + 4)); } plain = ed.length === 1 && ed[0] >= 0; off = plain ? ed[0] : 0; }
    return { fps: scale / gap, pts: plain ? pts.map(x => (x - off) / scale).filter(x => x >= 0) : null };
  }
  return null;
}
const inp = document.createElement('canvas');
// roi：只拿人附近的範圍去偵測。全身入鏡時人很小，先放大才抓得準
function pose(v, roi) {
  const W = v.videoWidth, H = v.videoHeight, a = roi || { x: 0, y: 0, w: W, h: H }, k = Math.min(1, 1024 / Math.max(a.w, a.h));
  inp.width = Math.round(a.w * k); inp.height = Math.round(a.h * k); inp.getContext('2d').drawImage(v, a.x, a.y, a.w, a.h, 0, 0, inp.width, inp.height);
  const r = detector.detect(inp), l = r.landmarks[0]; r.close?.();
  return l ? l.map(q => ({ x: a.x + q.x * a.w, y: a.y + q.y * a.h, v: q.visibility ?? 1 })) : null;
}
function around(ps, v) {
  const W = v.videoWidth, H = v.videoHeight, md = f => Darts.median(ps.map(f)); if (!ps.length) return null;
  const sx = md(p => (p[11].x + p[12].x) / 2), sy = md(p => (p[11].y + p[12].y) / 2), hx = md(p => (p[23].x + p[24].x) / 2), hy = md(p => (p[23].y + p[24].y) / 2), T = Math.hypot(sx - hx, sy - hy);
  if (T * 4.6 > H * .8) return null; // 人已經夠大
  const x0 = Math.max(0, sx - T * 2.4), x1 = Math.min(W, sx + T * 2.4), y0 = Math.max(0, sy - T * 1.5), y1 = Math.min(H, hy + T * 2.3); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const tiny = document.createElement('canvas'); tiny.width = 64; tiny.height = 64;
function thumb(v, a) { const g = tiny.getContext('2d', { willReadFrequently: true }); g.drawImage(v, a.x, a.y, a.w, a.h, 0, 0, 64, 64); return g.getImageData(0, 0, 64, 64).data; }
const same = (a, b) => { if (!a || !b) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
function live(v, p) {
  const c = $('live'), g = c.getContext('2d'), k = c.width / v.videoWidth; const h = Math.round(v.videoHeight * k); if (c.height !== h) c.height = h;
  g.drawImage(v, 0, 0, c.width, h); if (!p) return; g.strokeStyle = '#8fe6c4'; g.lineWidth = 4; g.lineCap = 'round';
  [[11, 13, 15], [12, 14, 16], [11, 12, 24, 23, 11]].forEach(l => { g.beginPath(); l.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](p[q].x * k, p[q].y * k)); g.stroke(); });
}
function progress(stage, f, t0) {
  $('stage').textContent = stage; $('bar').value = f; const s = (performance.now() - t0) / 1000;
  if (f > .08) $('eta').textContent = `大約還要 ${Math.max(1, Math.ceil(s / f * (1 - f) / 5) * 5)} 秒。請讓這個畫面保持開著。`;
}
// 畫面範圍：把每一鏢的頭、手臂、腰都包進來，三鏢共用同一個範圍
function cropFor(v, evs, samples) {
  const pts = [];
  samples.filter(s => s.p && evs.some(e => s.t > e.low - 1 && s.t < e.ext + .8)).forEach(s => [0, 7, 8, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24].forEach(i => { if (s.p[i].v > .4) pts.push(s.p[i]); }));
  const W = v.videoWidth, H = v.videoHeight, cl = (x, a, b) => Math.min(b, Math.max(a, x)); if (!pts.length) return { x: 0, y: 0, w: W, h: H };
  let x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x)), y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
  const mx = (x1 - x0) * .12, my = (y1 - y0) * .16; x0 -= mx; x1 += mx; y0 -= my * 1.4; y1 += my;
  let w = x1 - x0, h = y1 - y0; const A = .9; if (w / h < A) w = h * A; else h = w / A;
  h = Math.min(h, H); w = Math.min(w, W); // 高度不夠時寧可畫面變扁，也不切掉手
  if (w / h < A) h = Math.min(h, w / .6);
  return { x: cl((x0 + x1) / 2 - w / 2, 0, W - w), y: cl((y0 + y1) / 2 - h / 2, 0, H - h), w, h };
}
const grab = document.createElement('canvas');
function snap(v, crop) {
  grab.height = Math.round(Math.min(800, crop.h)); grab.width = Math.round(grab.height * crop.w / crop.h);
  grab.getContext('2d').drawImage(v, crop.x, crop.y, crop.w, crop.h, 0, 0, grab.width, grab.height);
  // 不用 toBlob：有些瀏覽器會把它排到閒置時才做，每格要等將近一秒
  const b = atob(grab.toDataURL('image/jpeg', .86).split(',')[1]), a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i);
  return new Blob([a], { type: 'image/jpeg' });
}
async function run(file) {
  const id = ++job, T0 = performance.now(), check = () => { if (id !== job) throw new Stop(); };
  urls.forEach(URL.revokeObjectURL); urls = []; S = null; show('work'); $('bar').removeAttribute('value'); $('stage').textContent = '下載分析工具'; $('eta').textContent = '第一次使用會比較久。';
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; const u = URL.createObjectURL(file);
  try {
    try { lock = await navigator.wakeLock?.request('screen'); } catch {}
    const meta = once(v, 'loadeddata', 20000); v.src = u; v.load(); await meta; check();
    if (v.duration > 180) throw new Bad('影片超過 3 分鐘。請先剪成三鏢以內的片段。');
    try { await getDetector(); } catch (e) { console.error(e); throw new Bad('分析工具下載失敗。請確認網路後再試一次。'); } check();
    const ff = await fileFrames(file).catch(() => null), fps = Math.min(240, Math.max(10, ff?.fps || 30)); check(); const tLoad = performance.now();
    const dur = v.duration, step = Math.max(.1, dur / 240), samples = []; let t0 = performance.now(), roi = null;
    for (let t = 0; t < dur - .03; t += step) { await seek(v, t); check(); let p = pose(v, roi); if (roi && !p) p = pose(v); if (p) roi = around([p], v); samples.push({ t, p }); live(v, p); progress('尋找每一鏢', t / dur, t0); await wait(0); }
    const found = Darts.findThrows(samples, step), evs = found.slice(0, 3), tCoarse = performance.now();
    if (samples.filter(s => s.p).length < samples.length * .3) throw new Bad('大部分畫面都找不到人。請確認整個上半身入鏡、光線充足。');
    if (!evs.length) throw new Bad('沒有找到出手動作。請確認是正側面拍攝，而且從架鏢到手伸直，整隻手臂都在畫面裡。');
    const crop = cropFor(v, evs, samples), plan = evs.map(e => Darts.fineTimes(e, fps, dur, ff?.pts)), total = plan.reduce((s, a) => s + a.length, 0), throws = [], fineRoi = around(samples.filter(s => s.p && evs.some(e => s.t > e.low - 1 && s.t < e.ext + 1)).map(s => s.p), v); const near = samples.filter(s => s.p && evs.some(e => s.t > e.low - 1 && s.t < e.ext + 1)).map(s => s.p), body = Darts.body(near), tight = body && Darts.box(body, v.videoWidth, v.videoHeight); let done = 0, dup = 0, bad = 0, last = null; t0 = performance.now();
    for (let k = 0; k < evs.length; k++) {
      const fr = []; for (const t of plan[k]) { const mt = Darts.frameTime(await seek(v, t), fps, ff?.pts); check(); let th = thumb(v, crop); if (same(th, last)) { await wait(60); th = thumb(v, crop); }
        progress(`分析第 ${k + 1} 鏢（共 ${evs.length} 鏢）`, ++done / total, t0); if (same(th, last)) { dup++; continue; } last = th; // 同一格畫面不重複放
        let p = pose(v, fineRoi); if (!Darts.fits(p, body)) p = pose(v, tight); if (!Darts.fits(p, body)) { bad++; continue; } if (p && !(fr.length && mt <= fr[fr.length - 1].t)) fr.push({ t: mt, p, img: snap(v, crop) }); live(v, p); await wait(0); }
      const th = Darts.makeThrow(fr, evs[k].side); if (th) throws.push(th);
    }
    if (!throws.length) throw new Bad('有找到出手動作，但畫面不夠清楚，沒辦法分析。');
    const now = performance.now(), swing = Darts.median(throws.map(t => Darts.measure(t).swing));
    S = { throws, crop, q: Darts.quality(samples, { fps, slow: swing > .45 }), samples, evs, info: { fps, exact: !!ff?.pts, step, swing, coarse: samples.length, fine: total, dup, bad, roi: fineRoi, paintMs, sec: { load: (tLoad - T0) / 1000, coarse: (tCoarse - tLoad) / 1000, fine: (now - tCoarse) / 1000 } } };
    if (found.length > 3) S.q.push(`找到 ${found.length} 鏢，只分析前三鏢。`);
    $('took').textContent = `這次分析花了 ${Math.round((now - T0) / 1000)} 秒（下載工具 ${Math.round((tLoad - T0) / 1000)} 秒、分析 ${Math.round((now - tLoad) / 1000)} 秒）。`; cur = 0; ph = 'rel'; $('out').hidden = true; $('vout').hidden = true; show('review'); renderAll(); scrollTo(0, 0); countOnce();
  } catch (e) {
    if (e instanceof Stop) return; if (!(e instanceof Bad)) console.error(e);
    $('failMsg').textContent = e instanceof Bad ? e.message : '分析時發生問題，請再試一次。如果手機記憶體不足，請先關掉其他 App。'; show('fail');
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); if (id === job) { lock?.release?.(); lock = null; } }
}
const PH = { set: '架鏢', tb: '回拉', rel: '放鏢' }, bitmaps = new Map();
async function bmp(f) {
  if (bitmaps.has(f)) return bitmaps.get(f); const b = await createImageBitmap(f.img); bitmaps.set(f, b);
  if (bitmaps.size > 12) { const [k, o] = bitmaps.entries().next().value; bitmaps.delete(k); o.close(); } return b;
}
let drawId = 0;
async function view(i) {
  const th = S.throws[cur], id = ++drawId, img = await bmp(th.frames[i]); if (id !== drawId) return;
  const c = $('view'); c.width = 720; c.height = Math.round(720 * S.crop.h / S.crop.w); Draw.frame(c.getContext('2d'), img, th, i, S.crop, { x: 0, y: 0, w: c.width, h: c.height }, Draw.COL[cur]);
  // 手部放大，不畫線，方便看鏢離手的那一格
  const h = $('hand'), g = h.getContext('2d'), z = img.width / S.crop.w, p = th.frames[i].s, [, E, W] = Darts.ARM[th.side], arm = Darts.dist(p[E], p[W]) * z, sw = arm * 3, sh = sw * h.height / h.width;
  const x = Math.max(0, Math.min(img.width - sw, (p[W].x - S.crop.x) * z - sw / 2)), y = Math.max(0, (p[W].y - S.crop.y) * z - sh * .65);
  h.hidden = ph !== 'rel'; g.fillStyle = '#000'; g.fillRect(0, 0, h.width, h.height); g.drawImage(img, x, y, sw, sh, 0, 0, h.width, h.height);
}
function renderAll() {
  const act = document.activeElement, key = act?.dataset?.i !== undefined ? `#throws [data-i="${act.dataset.i}"]` : act?.dataset?.k ? `#phases [data-k="${act.dataset.k}"]` : ''; // 重畫後把鍵盤焦點放回原本的按鈕
  const ms = S.throws.map(Darts.measure), notes = Darts.comments(ms, S.throws.every(t => t.ok)), th = S.throws[cur];
  $('quality').innerHTML = S.q.map(() => '<div class="warn"></div>').join(''); [...$('quality').children].forEach((e, i) => e.textContent = S.q[i]);
  $('throws').innerHTML = S.throws.map((_, i) => `<button class="tab" style="--c:${Draw.COL[i]}" aria-pressed="${i === cur}" data-i="${i}"><i class="dot"></i>第 ${i + 1} 鏢</button>`).join('');
  $('phases').innerHTML = Object.keys(PH).map(k => `<button class="tab" aria-pressed="${k === ph}" data-k="${k}">${PH[k]} ${Math.round(ms[cur].ang[k])}°</button>`).join('');
  $('scrub').max = th.frames.length - 1; $('scrub').value = th.idx[ph]; $('del').disabled = S.throws.length < 2;
  $('tbl').innerHTML = ms.map((m, i) => `<tr><td style="--c:${Draw.COL[i]}"><i class="dot"></i>第 ${i + 1} 鏢</td>${['set', 'tb', 'rel'].map(k => `<td>${Math.round(m.ang[k])}°</td>`).join('')}</tr>`).join('');
  $('notes').innerHTML = notes.map(n => `<li class="${n.ok ? '' : 'w'}"><b>${n.h}</b>${n.t}</li>`).join('');
  $('cmpT').textContent = ms.length > 1 ? Draw.many(ms.length) + '比較圖' : '軌跡圖'; clearTimeout(cmpTimer); $('dlp').removeAttribute('href');
  cmpTimer = setTimeout(() => { Draw.compare($('cmp'), ms, notes); $('cmp').toBlob(b => { if (cmpUrl) URL.revokeObjectURL(cmpUrl); cmpUrl = URL.createObjectURL(b); $('dlp').href = cmpUrl; $('dlp').download = '飛鏢比較圖.png'; }, 'image/png'); }, 400); // 停手後才畫，逐格調整才不會卡
  const [lo, hi] = limits(); $('prev').disabled = th.idx[ph] <= lo; $('next').disabled = th.idx[ph] >= hi;
  $('pos').textContent = `${PH[ph]}：第 ${th.idx[ph] + 1} 格，共 ${th.frames.length} 格。` + (th.idx[ph] >= hi && ph !== 'rel' ? `再往後就是${ph === 'set' ? '回拉' : '放鏢'}了，要先調${ph === 'set' ? '回拉' : '放鏢'}。` : th.idx[ph] >= hi ? '已經是最後一格。' : th.idx[ph] <= lo && ph !== 'set' ? `再往前就是${ph === 'rel' ? '回拉' : '架鏢'}了，要先調${ph === 'rel' ? '回拉' : '架鏢'}。` : '');
  $('ok').disabled = !!th.ok; $('ok').textContent = th.ok ? `第 ${cur + 1} 鏢的放鏢點已確認` : `第 ${cur + 1} 鏢就是在這一格放鏢`; $('ok').hidden = ph !== 'rel';
  const all = S.throws.every(t => t.ok); $('ok').classList.toggle('main', !all); $('mk').classList.toggle('main', all && $('vout').hidden); // 主按鈕跟著步驟走：先確認，再做影片
  if (key) document.querySelector(key)?.focus({ preventScroll: true });
  view(th.idx[ph]);
}
let cmpTimer = 0, cmpUrl = '';
function limits() { const { idx, frames } = S.throws[cur]; return ph === 'set' ? [0, idx.tb] : ph === 'tb' ? [idx.set, idx.rel - 1] : [idx.tb + 1, frames.length - 1]; }
function setIdx(i) {
  const th = S.throws[cur], [lo, hi] = limits(); i = Math.max(lo, Math.min(hi, i));
  if (ph === 'rel' && th.idx.rel !== i) th.ok = false; th.idx[ph] = i; renderAll();
}
async function makeVideo() {
  if (busy) return; busy = true; $('mk').disabled = true; $('out').hidden = false; $('vout').hidden = true; $('mkbar').hidden = false; $('mkmsg').textContent = '製作中，請讓這個畫面保持開著。'; $('mk').classList.remove('main'); $('out').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  let rec, stream;
  try {
    const cv = document.createElement('canvas'); cv.width = 720; cv.height = 1280; const c = cv.getContext('2d'), st = S, ms = st.throws.map(Darts.measure);
    const type = ['video/mp4;codecs=avc1.640020', 'video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder?.isTypeSupported(t));
    if (!type || !cv.captureStream) throw new Bad('這個瀏覽器不能製作影片。請改用新版 Safari 或 Chrome，或先下載比較圖。');
    const sh = Math.min(680 / st.crop.w, 800 / st.crop.h), box = { w: st.crop.w * sh, h: st.crop.h * sh }; box.x = (720 - box.w) / 2; box.y = 168 + (800 - box.h) / 2;
    // 時間表：架鏢快速帶過，放鏢前後逐格慢動作，放鏢停一下
    const tl = []; st.throws.forEach((th, k) => { const d = th.frames.slice(1).map((f, i) => f.t - th.frames[i].t), dense = d.filter(x => x < .1).length || 1, slow = Math.min(.14, Math.max(1 / 30, 4 / dense)); th.frames.forEach((f, i) => { let s = (d[i] ?? .1) < .1 ? slow : .06; if (i === th.idx.rel) s = .9; if (i === th.frames.length - 1) s = .5; tl.push({ k, i, s }); }); });
    const outro = 4.5, total = tl.reduce((s, q) => s + q.s, 0) + outro;
    const paint = async q => {
      const th = st.throws[q.k], img = await bmp(th.frames[q.i]); Draw.bg(c, 720, 1280); Draw.head(c, 720, `第 ${q.k + 1} 鏢　${Draw.phase(th, q.i)}`);
      Draw.frame(c, img, th, q.i, st.crop, box, Draw.COL[q.k], ms.slice(0, q.k).map((m, i) => ({ path: m.path, color: Draw.COL[i] })));
      const vals = ['set', 'tb', 'rel']; vals.forEach((n, j) => { const on = q.i >= th.idx[n], x = 140 + j * 220; Draw.text(c, PH[n], x, 1040, 28, on ? Draw.GOLD : '#6d6145', 'center'); Draw.text(c, on ? Math.round(ms[q.k].ang[n]) + '°' : '–', x, 1112, 62, on ? Draw.INK : '#6d6145', 'center', 700); });
      ms.forEach((_, i) => { c.globalAlpha = i === q.k ? 1 : .35; Draw.dot(c, { x: 360 + (i - (ms.length - 1) / 2) * 44, y: 1170 }, 11, Draw.COL[i]); }); c.globalAlpha = 1; Draw.text(c, '側面 2D 估算・慢動作', 360, 1236, 20, Draw.DIM, 'center', 500);
    };
    await paint(tl[0]); stream = cv.captureStream(30); rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 7e6 }); const parts = []; rec.ondataavailable = e => e.data.size && parts.push(e.data);
    const ended = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = () => no(new Error('rec')); }); rec.start(1000);
    const t0 = performance.now(); let at = 0;
    for (const q of tl) { await paint(q); at += q.s; $('mkbar').value = at / total; const w = t0 + at * 1000 - performance.now(); if (w > 0) await wait(w); }
    const o0 = performance.now(); for (let e = 0; e < outro; e = (performance.now() - o0) / 1000) { Draw.bg(c, 720, 1280); Draw.head(c, 720, Draw.many(ms.length) + '手腕軌跡：架鏢 → 放鏢'); Draw.paths(c, ms, { x: 28, y: 200, w: 664, h: 640 }, Math.min(1, e / 1.5)); Draw.table(c, ms, 28, 940, 664); Draw.text(c, '側面 2D 估算', 360, 1236, 20, Draw.DIM, 'center', 500); $('mkbar').value = Math.min(1, (at + e) / total); await wait(33); }
    rec.stop(); await ended; if (st !== S) return;
    const base = type.split(';')[0], ext = base === 'video/mp4' ? 'mp4' : 'webm', blob = new Blob(parts, { type: base }), u = URL.createObjectURL(blob); urls.push(u); S.video = blob;
    $('res').src = u; $('dlv').href = u; $('dlv').download = `飛鏢動作分析.${ext}`; $('vout').hidden = false; $('mkbar').hidden = true; $('mkmsg').textContent = ext === 'mp4' ? '完成了。' : '完成了。這個瀏覽器做出來的是 WebM 格式，有些 App 可能打不開。';
    const f = new File([blob], `dart-analysis.${ext}`, { type: base }), can = navigator.canShare?.({ files: [f] }); $('share').hidden = !can; $('share').onclick = () => navigator.share({ files: [f] }).catch(() => {});
  } catch (e) { if (!(e instanceof Bad)) console.error(e); $('mkbar').hidden = true; $('mkmsg').textContent = e instanceof Bad ? e.message : '影片製作失敗，請再試一次。'; }
  finally { stream?.getTracks().forEach(t => t.stop()); busy = false; $('mk').disabled = false; if (S) renderAll(); }
}
// 使用人數：每台裝置第一次分析成功時加 1，只送出「加 1」這件事。計數服務連不上時就不顯示，不影響分析
const COUNTER = 'https://abacus.jasoncameron.dev', COUNT_KEY = 'milu-darts-analyzer/users', PUBLIC = location.hostname.endsWith('github.io');
async function counter(action) {
  if (!PUBLIC) return;
  try {
    const r = await fetch(`${COUNTER}/${action}/${COUNT_KEY}`, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout?.(8000) }); if (!r.ok) return;
    const n = Number((await r.json()).value); if (action === 'hit') localStorage.setItem('counted', '1');
    if (Number.isFinite(n) && n >= 0) { $('users').textContent = `已有 ${n.toLocaleString('zh-TW')} 人使用`; $('users').hidden = false; }
  } catch {}
}
function countOnce() { try { if (localStorage.getItem('counted')) return; } catch { return; } counter('hit'); }
counter('get');
// 在 LINE、Facebook、Instagram 等 App 內建瀏覽器裡，才多顯示詳細提醒
$('inapp').hidden = !/\bLine\/|FBAN|FBAV|FB_IAB|Instagram|MicroMessenger/i.test(navigator.userAgent);
const reset = () => { job++; S = null; show('start'); scrollTo(0, 0); };
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) run(f); };
$('cancel').onclick = $('again1').onclick = $('again2').onclick = reset;
$('throws').onclick = e => { const b = e.target.closest('button'); if (b) { cur = +b.dataset.i; renderAll(); } };
$('phases').onclick = e => { const b = e.target.closest('button'); if (b) { ph = b.dataset.k; renderAll(); } };
$('scrub').oninput = e => setIdx(+e.target.value); $('prev').onclick = () => setIdx(S.throws[cur].idx[ph] - 1); $('next').onclick = () => setIdx(S.throws[cur].idx[ph] + 1);
$('ok').onclick = () => { S.throws[cur].ok = true; const n = S.throws.findIndex(t => !t.ok); if (n >= 0) cur = n; renderAll(); };
$('del').onclick = () => { if (!confirm(`要刪掉第 ${cur + 1} 鏢嗎？刪掉後要重新分析才能找回來。`)) return; S.throws.splice(cur, 1); cur = 0; renderAll(); }; $('mk').onclick = makeVideo;
window.dartsTest = { run, makeVideo, get S() { return S; } };
}
