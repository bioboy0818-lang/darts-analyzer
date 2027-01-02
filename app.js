{
const VER = '1.4.0', CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODEL = m => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${m}/float16/1/pose_landmarker_${m}.task`;
const $ = id => document.getElementById(id), show = (...ids) => ['start', 'pair', 'work', 'fail', 'review'].forEach(s => $(s).hidden = !ids.includes(s));
const wait = ms => new Promise(r => setTimeout(r, ms)), glide = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
const PH = { set: '架鏢', tb: '回拉', rel: '放鏢' };
let detector, detKind, job = 0, S = null, prior = null, cur = 0, ph = 'rel', busy = false, urls = [], lock = null, flip = null;
class Stop extends Error {}
class Bad extends Error { constructor(s, ...a) { super(s); this.a = a; } } // 訊息用中文原文，顯示時才翻譯
// 會變動的文字：記住原文和數字，切換語言時重寫一次
const put = (id, s, ...a) => { const e = $(id); e._m = [s, a]; e.textContent = T(s, ...a); };
const LIVE = ['stage', 'eta', 'failMsg', 'mkmsg', 'trkMsg', 'took', 'users', 'lookMsg', 'handMsg', 'who', 'stdT', 'stdB', 'myMsg', 'toStdMsg'];
// 記住這台裝置上次的選擇（要畫哪些軌跡、影片樣式），只存在瀏覽器裡
const keep = { get(k, d) { try { return localStorage.getItem('da.' + k) || d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('da.' + k, v); } catch {} } };
let parts = keep.get('parts', 'w').split('').filter(k => 'wesc'.includes(k)), look = keep.get('look', 'real') === 'dark' ? 'dark' : 'real'; if (!parts.length) parts = ['w'];
// 身體重心（c）要拍到腳才算得出來。選擇會記住，這支影片沒拍到腳就先不畫
const legs = () => !!S?.whole && S.throws.every(t => t.feet), shown = () => { const a = parts.filter(k => (k !== 'c' || legs()) && (k !== 'm' || S?.std)); return a.length ? a : ['w']; };
// ── 兩支影片比較 ──
// std 是標準動作：只有手肘、上臂的角度（Darts.curve），加上用哪種模式分析、第幾鏢、哪一天。存在這台裝置，不存影片
// role：現在分析的是標準動作（std）、要比較的影片（mine），還是單一影片（null）
let std = null, role = null; try { const q = JSON.parse(keep.get('std', 'null')); if (q?.v === 1 && q.a?.length > 2 * Darts.PER && q.u?.length === q.a.length) std = { ...q, dpf: Math.round(q.dpf) }; } catch {}
function saveStd(th) { std = { v: 1, kind: S.kind, n: S.throws.indexOf(th) + 1, at: Date.now(), dir: Darts.measure(th).dir, ...Darts.curve(th) }; keep.set('std', JSON.stringify(std)); }
function openPair() { job++; S = prior = null; sleep(); show('pair'); pairPage(); scrollTo(0, 0); }
function pairPage() {
  const has = !!std; $('stdHas').hidden = $('stdDel').hidden = !has; $('stdHow').hidden = has; put('stdB', has ? '換一支標準影片' : '選標準影片'); $('stdPick').classList.toggle('main', !has); $('myPick').classList.toggle('main', has); $('myPick').classList.toggle('off', !has); $('myFile').disabled = !has;
  const other = has && std.kind !== ($('fast').checked ? 'full' : 'heavy'); $('myMsg').hidden = has && !other; put('myMsg', !has ? '先選好標準動作，才能選自己的影片。' : std.kind === 'heavy' ? '標準動作是用一般模式分析的，這次也會用一般模式，才比得準。' : '標準動作是用快速模式分析的，這次也會用快速模式，才比得準。');
  if (!has) return; const d = new Date(std.at); put('stdT', '{0} 的第 {1} 鏢。數字是手肘角度。', `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`, std.n); const cv = $('stdC'); cv.width = 720; cv.height = 290; const g = cv.getContext('2d'); g.fillStyle = '#211b10'; g.fillRect(0, 0, 720, 290); Draw.moments(g, std, null, 14, 14, 692, std.dir, std.dpf > Darts.COARSE ? 'none' : std.dpf > Darts.FINE ? 'coarse' : 'fine');
}

async function getDetector() {
  const kind = role === 'mine' && std ? std.kind : $('fast').checked ? 'full' : 'heavy'; // heavy 較準，full 較快。比較時兩支要用同一種，上臂角度才不會差 7～9°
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
async function openVideo(file) {
  const v = document.createElement('video'), u = URL.createObjectURL(file), close = () => { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); }; v.muted = true; v.playsInline = true; v.preload = 'auto';
  try { const meta = once(v, 'loadeddata', 20000); v.src = u; v.load(); await meta; } catch (e) { close(); throw e; }
  return { v, close };
}
const awake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} }, sleep = () => { lock?.release?.(); lock = null; };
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
// 是不是同一張畫面存成兩格。壓縮過，不會每個點都一樣：量過六段影片，同一張平均差 0.12 以內，不同張 0.3 以上（連手沒動的時候也是）
const twin = (a, b) => { if (!a || !b) return false; let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s < .2 * .75 * a.length; };
function live(v, p) {
  const c = $('live'), g = c.getContext('2d'), k = c.width / v.videoWidth; const h = Math.round(v.videoHeight * k); if (c.height !== h) c.height = h;
  g.drawImage(v, 0, 0, c.width, h); if (!p) return; g.strokeStyle = '#8fe6c4'; g.lineWidth = 4; g.lineCap = 'round';
  [[11, 13], [13, 15], [12, 14], [14, 16], [11, 12], [12, 24], [24, 23], [23, 11]].forEach(l => { if (l.some(q => p[q].v < .5)) return; g.beginPath(); l.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](p[q].x * k, p[q].y * k)); g.stroke(); }); // 看不清楚的部位不畫。這裡還不知道哪隻是投擲手，門檻放低一點
}
function progress(stage, f, t0) {
  put('stage', ...stage); $('bar').value = f; const s = (performance.now() - t0) / 1000;
  if (f > .08) put('eta', '大約還要 {0} 秒。請讓這個畫面保持開著。', Math.max(1, Math.ceil(s / f * (1 - f) / 5) * 5));
}
// 畫面範圍：把每一鏢的頭、手臂、腰都包進來，三鏢共用同一個範圍。whole：連腿和腳一起，看身體重心用
function cropFor(v, evs, samples, whole) {
  const pts = [], far = evs[0].side === 'R' ? [13, 15, 19] : [14, 16, 20]; // far：另一隻手，被擋住時位置是猜的，不能算進來
  samples.filter(s => s.p && evs.some(e => s.t > e.low - 1 && s.t < e.ext + .8)).forEach(s => [0, 7, 8, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24, ...(whole ? Darts.FEET : [])].forEach(i => { if (s.p[i].v > (far.includes(i) ? Darts.SEEN : .4)) pts.push(s.p[i]); }));
  const W = v.videoWidth, H = v.videoHeight, cl = (x, a, b) => Math.min(b, Math.max(a, x)); if (!pts.length) return { x: 0, y: 0, w: W, h: H };
  let x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x)), y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
  const mx = (x1 - x0) * .12, my = (y1 - y0) * (whole ? .07 : .16); x0 -= mx; x1 += mx; y0 -= my * 1.4; y1 += my;
  let w = x1 - x0, h = y1 - y0; const A = .9; if (w / h < A) w = h * A; else h = w / A;
  h = Math.min(h, H); w = Math.min(w, W); // 高度不夠時寧可畫面變扁，也不切掉手
  if (w / h < A) h = Math.min(h, w / .6);
  return { x: cl((x0 + x1) / 2 - w / 2, 0, W - w), y: cl((y0 + y1) / 2 - h / 2, 0, H - h), w, h };
}
const grab = document.createElement('canvas');
// 把影片的一塊範圍存成 JPEG，w、h 是存檔的大小
function snap(v, r, w, h, q = .86) {
  grab.width = Math.round(w); grab.height = Math.round(h); grab.getContext('2d').drawImage(v, r.x, r.y, r.w, r.h, 0, 0, grab.width, grab.height);
  // 不用 toBlob：有些瀏覽器會把它排到閒置時才做，每格要等將近一秒
  const b = atob(grab.toDataURL('image/jpeg', q).split(',')[1]), a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i);
  return new Blob([a], { type: 'image/jpeg' });
}
const snapArm = (v, c) => { const h = Math.min(800, c.h); return snap(v, c, Math.round(h) * c.w / c.h, h); };

// as：分析的是標準動作（std）還是要比較的影片（mine），單一影片不用給。redo：改慣用手時用 { side, samples, fly }，沿用已經掃過的骨架，只重看每一鏢。做不成就回到原本的結果（prior）
async function run(file, { as = null, redo = null } = {}) {
  const id = ++job, T0 = performance.now(), check = () => { if (id !== job) throw new Stop(); }; let o = null;
  urls.forEach(URL.revokeObjectURL); urls = []; prior = redo ? S : null; S = null; $('handMsg').hidden = true; role = as; $('who').hidden = !as; if (as) put('who', as === 'std' ? '標準動作' : '自己的三鏢'); show('work'); $('bar').removeAttribute('value'); put('stage', redo ? '準備中' : '下載分析工具'); put('eta', redo ? '請讓這個畫面保持開著。' : '第一次使用會比較久。');
  try {
    await awake(); o = await openVideo(file); const v = o.v; check();
    if (v.duration > 180) throw new Bad('影片超過 3 分鐘。請先剪成三鏢以內的片段。');
    try { await getDetector(); } catch (e) { console.error(e); throw new Bad('分析工具下載失敗。請確認網路後再試一次。'); } check();
    const ff = await fileFrames(file).catch(() => null), fps = Math.min(240, Math.max(10, ff?.fps || 30)); check(); const tLoad = performance.now();
    const dur = v.duration, step = Math.max(.1, dur / 240), samples = redo?.samples || []; let t0 = performance.now(), roi = null;
    if (!redo) for (let t = 0; t < dur - .03; t += step) { await seek(v, t); check(); let p = pose(v, roi); if (roi && !p) p = pose(v); if (p) roi = around([p], v); samples.push({ t, p }); live(v, p); progress(['尋找每一鏢'], t / dur, t0); await wait(0); }
    const found = Darts.findThrows(samples, step, redo?.side), evs = found.slice(0, 3), tCoarse = performance.now();
    if (samples.filter(s => s.p).length < samples.length * .3) throw new Bad('大部分畫面都找不到人。請確認整個上半身入鏡、光線充足。');
    if (!evs.length) throw new Bad('沒有找到出手動作。請確認是正側面拍攝，而且從架鏢到手伸直，整隻手臂都在畫面裡。');
    const near = samples.filter(s => s.p && evs.some(e => s.t > e.low - 1 && s.t < e.ext + 1)).map(s => s.p), crop = cropFor(v, evs, samples), fineRoi = around(near, v), body = Darts.body(near), tight = body && Darts.box(body, v.videoWidth, v.videoHeight), whole = Darts.feetIn(near, v.videoWidth, v.videoHeight) && cropFor(v, evs, samples, true);
    const plan = evs.map(e => Darts.fineTimes(e, fps, dur, ff?.pts)), total = plan.reduce((s, a) => s + a.length, 0), throws = []; let done = 0, dup = 0, bad = 0, last = null; t0 = performance.now();
    for (let k = 0; k < evs.length; k++) {
      const fr = []; for (const t of plan[k]) {
        const mt = Darts.frameTime(await seek(v, t), fps, ff?.pts); check(); let th = thumb(v, crop); if (same(th, last)) { await wait(60); th = thumb(v, crop); }
        progress(['分析第 {0} 鏢（共 {1} 鏢）', k + 1, evs.length], ++done / total, t0); if (same(th, last)) { dup++; continue; } const again = twin(th, last); last = th; // 同一格畫面不重複放
        let p = pose(v, fineRoi); if (!Darts.fits(p, body)) p = pose(v, tight); if (!Darts.fits(p, body)) { bad++; continue; } if (p && !(fr.length && mt <= fr[fr.length - 1].t)) fr.push({ t: mt, p, same: again, img: snapArm(v, crop), full: whole && snapArm(v, whole) }); live(v, p); await wait(0);
      }
      const th = Darts.makeThrow(fr, evs[k].side); if (th) throws.push(th);
    }
    if (!throws.length) throw new Bad('有找到出手動作，但骨架抓不準。請拍到從頭到腰，整隻手臂也要在畫面裡。'); Darts.settle(throws);
    const now = performance.now(), swing = Darts.median(throws.map(t => Darts.measure(t).swing));
    S = { file, throws, crop, whole, role, kind: detKind, std: as === 'mine' ? std : null, side: evs[0].side, clock: { fps, pts: ff?.pts, dur }, q: [], samples, evs, flown: false, info: { fps, exact: !!ff?.pts, step, swing, coarse: samples.length, fine: total, dup, bad, roi: fineRoi, paintMs, sec: { load: (tLoad - T0) / 1000, coarse: (tCoarse - tLoad) / 1000, fine: (now - tCoarse) / 1000 } } };
    if (found.length > 3) S.q.push(['找到 {0} 鏢，只分析前三鏢。', found.length]);
    if (throws.length < evs.length) S.q.push(['有 {0} 鏢的骨架抓不準，沒有列入。請拍到從頭到腰，整隻手臂也要在畫面裡。', evs.length - throws.length]);
    parts = parts.filter(k => k !== 'd' && k !== 'm'); if (S.std) parts.push('m'); if (as !== 'std' && ($('dart').checked || redo?.fly)) await flights(v, S, check); prior = null; const end = performance.now();
    put('took', '這次分析花了 {0} 秒（下載工具 {1} 秒、分析 {2} 秒）。', Math.round((end - T0) / 1000), Math.round((tLoad - T0) / 1000), Math.round((end - tLoad) / 1000)); results();
  } catch (e) {
    if (e instanceof Stop) return; if (!(e instanceof Bad)) console.error(e); if (back()) return tell(e instanceof Bad ? noHand(redo.side) : '分析時發生問題，維持原本的結果。請再試一次。');
    if (e instanceof Bad) put('failMsg', e.message, ...e.a); else put('failMsg', '分析時發生問題，請再試一次。如果手機記憶體不足，請先關掉其他 App。'); show('fail');
  } finally { o?.close(); if (id === job) sleep(); }
}
const noFly = () => { parts = parts.filter(k => k !== 'd'); if (!parts.length) parts = ['w']; };
// 改慣用手沒成功或取消時，回到原本的結果
function back() { if (!prior) return false; S = prior; prior = null; if (!S.flown) noFly(); results(); return true; }
const noHand = side => side === 'R' ? '找不到右手的出手動作，維持原本的結果。如果是左右相反的自拍影片，不用改，角度一樣準。' : '找不到左手的出手動作，維持原本的結果。如果是左右相反的自拍影片，不用改，角度一樣準。', tell = s => { put('handMsg', s); $('handMsg').hidden = false; };
function switchHand() {
  const side = S.side === 'R' ? 'L' : 'R'; if (!Darts.findThrows(S.samples, S.info.step, side).length) return tell(noHand(side));
  run(S.file, { as: S.role, redo: { side, samples: S.samples, fly: S.flown } });
}
function results() { cur = role === 'std' ? Darts.clearest(S.throws) : 0; ph = 'rel'; flip = null; $('toStdMsg').hidden = true; $('out').hidden = true; $('vout').hidden = true; show('review'); renderAll(); scrollTo(0, $('review').offsetTop - 8); countOnce(); }

// ── 飛鏢飛行：離手後的畫面和離手前的背景比較，找出飛行中的鏢（計算在 flight.js）──
const lab = document.createElement('canvas');
async function flights(v, st, check) {
  const { fps, pts, dur } = st.clock, W = v.videoWidth, H = v.videoHeight, jobs = [], t0 = performance.now(); let done = 0, last = pts ? pts.length - 1 : Math.floor(dur * fps) - 1;
  const idx = t => pts ? pts.indexOf(Darts.frameTime(t, fps, pts)) : Math.max(0, Math.min(last, Math.floor(t * fps + .25)));
  const mid = i => pts ? (i < last ? (pts[i] + pts[i + 1]) / 2 : pts[i] + .001) : (i + .5) / fps;
  for (const th of st.throws) { // 要找的範圍：從手開始，往鏢靶的方向
    const m = Darts.measure(th), P = 100 / m.cm, hand = th.frames[th.idx.rel].w, len = Math.min(m.dir < 0 ? hand.x : W - hand.x, 3.1 * P); th.fly = { ok: false, why: 'edge' }; if (len < .55 * P) continue;
    const x0 = Math.max(0, hand.x - (m.dir < 0 ? len : .3 * P)), x1 = Math.min(W, hand.x + (m.dir < 0 ? .3 * P : len)), y0 = Math.max(0, hand.y - .85 * P), y1 = Math.min(H, hand.y + .55 * P);
    const slow = Math.max(1, m.swing / .12), hop = Math.max(1, Math.floor(.0085 * slow * fps + .4)), a = idx(th.frames[th.idx.rel].t); // slow＝慢動作大約放慢幾倍；hop＝每隔幾格取一張
    jobs.push({ th, P, dir: m.dir, slow, hop, a, n: Math.min(84, Math.ceil((Math.min(idx(dur), idx(th.frames[th.idx.rel].t + .62 * slow)) - a) / hop)), R: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } });
  }
  st.flown = true; if (!parts.includes('d')) parts.push('d'); if (!jobs.length) return;
  const all = [...jobs.map(j => j.R), { ...st.crop, h: st.crop.h * .85 }], x0 = Math.min(...all.map(r => r.x)), y0 = Math.min(...all.map(r => r.y)); st.wide = { x: x0, y: y0, w: Math.max(...all.map(r => r.x + r.w)) - x0, h: Math.max(...all.map(r => r.y + r.h)) - y0 };
  const total = jobs.reduce((s, j) => s + j.n + 7, 0), ww = Math.min(960, st.wide.w), wh = ww * st.wide.h / st.wide.w;
  for (const { th, P, dir, slow, hop, a, n, R } of jobs) {
    const no = st.throws.indexOf(th) + 1, step = () => progress(['追蹤第 {0} 鏢的飛行', no], Math.min(1, ++done / total), t0), k = Math.min(1, 360 / P), w = Math.round(R.w * k), h = Math.round(R.h * k), rel = th.frames[th.idx.rel].t; lab.width = w; lab.height = h;
    const g = lab.getContext('2d', { willReadFrequently: true }), draw = () => { g.setTransform(dir < 0 ? 1 : -1, 0, 0, 1, dir < 0 ? 0 : w, 0); g.drawImage(v, R.x, R.y, R.w, R.h, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
    // Safari 換格後畫面可能慢半拍：和上一張完全相同就再等一下，還是一樣才當成重複的格
    let seen = null; const shot = async () => { let d = draw(); for (let i = 0; i < 3 && same(d, seen); i++) { await wait(40); d = draw(); } const dup = same(d, seen); seen = d; return dup ? null : d; };
    const b1 = idx(rel - Math.min(.17 * slow, rel * .3)), b0 = Math.min(b1, idx(Math.max(0, rel - .9 * slow))), back = [];
    for (let i = 0; i < 7; i++) { await seek(v, mid(Math.round(b0 + (b1 - b0) * i / 6))); check(); const d = await shot(); if (d) back.push(d); step(); }
    const tk = Flight.create(w, h, P * k, 5.2 * hop / fps / slow * P * k), imgs = new Map(); tk.background(back); let prev = -1;
    for (let j = 0; j < n; j++) {
      const t = Darts.frameTime(await seek(v, mid(Math.min(last, a + j * hop))), fps, pts); check(); step(); if (t <= prev) continue; const d = await shot(); check(); if (!d) continue; prev = t;
      tk.add(t, d); imgs.set(t, snap(v, st.wide, ww, wh, .82)); if (j % 3 === 0) live(v); await wait(0);
      if (j >= 45 && j % 15 === 0) { const b = tk.follow(), e = b?.tr; if (e && e.length > 12) { const [s0, p0] = e[0], [s1, p1] = e[e.length - 1], vx = (p1.x - p0.x) / (s1 - s0); if (p0.x - (p1.x + vx * (tk.size() - 1 - s1)) > 2.7 * P * k || p1.x + vx * (tk.size() - 1 - s1) < -.3 * P * k) break; } } // 早就該到靶了，不用再看
    }
    const r = tk.solve(rel, rel + .014 * slow); if (!r.ok) { th.fly = r; continue; }
    const X = x => dir < 0 ? R.x + x / k : R.x + R.w - x / k, Y = y => R.y + y / k, d0 = r.pts[0].dt, d1 = r.pts[r.pts.length - 1].dt;
    th.fly = { ok: true, dir, S: P, launch: r.launch, n: r.n, err: r.err / k, cls: Flight.classify(r), pts: r.pts.map(p => ({ ...p, x: X(p.x), y: Y(p.y), img: imgs.get(p.t) })), curve: Array.from({ length: 49 }, (_, i) => { const d = d0 + (d1 - d0) * i / 48; return { t: rel + d, x: X(Flight.ev(r.fx, d)), y: Y(Flight.ev(r.fy, d)) }; }) };
  }
}
// 在結果頁才勾「飛鏢」：重新打開同一支影片，只補看飛行
async function addFlights() {
  const st = S, id = ++job, check = () => { if (id !== job) throw new Stop(); }; let o = null; show('work'); $('bar').removeAttribute('value'); put('stage', '準備中'); put('eta', '請讓這個畫面保持開著。'); scrollTo(0, 0);
  try { await awake(); o = await openVideo(st.file); check(); await flights(o.v, st, check); }
  catch (e) { if (e instanceof Stop) return; console.error(e); st.flown = true; st.throws.forEach(t => { t.fly ||= { ok: false, why: 'none' }; }); }
  finally { o?.close(); if (id === job) sleep(); }
  $('vout').hidden = true; show('review'); renderAll(); $('fly').scrollIntoView();
}
const WHY = { edge: '鏢一離手就飛出畫面。想看飛行，請把鏢靶也拍進來。', none: '找不到飛行中的鏢。手機固定、背景單純、光線充足會比較好抓。', few: '只看到一小段，沒辦法判讀。手機固定、背景單純、光線充足會比較好抓。' };
function flyNotes() {
  const seen = new Set(), out = S.throws.map((t, i) => {
    const f = t.fly; if (!f.ok) return { ok: false, h: `${Draw.nth(i)}${T('：')}${T('看不清楚')}`, t: T(WHY[f.why]) };
    const c = f.cls, k = c.kind, up = f.launch >= 0 ? T('離手時往上約 {0}°。', Math.round(f.launch)) : T('離手時往下約 {0}°。', Math.round(-f.launch)); let say;
    if (k === 'front' || k === 'front-') say = c.end > 3 ? T('離手後鏢翼翹起，鏢頭最多低約 {0}°，後段換鏢頭翹高約 {1}°。', -c.start, c.end) : T('離手後鏢翼翹起，鏢頭最多低約 {0}°。', -c.start);
    else if (k === 'front?') say = T('後段鏢頭翹高約 {0}°，是鏢翼先翹、再拉過頭的樣子。離手後的前段看不清楚，分不出輕重。', c.end);
    else if (k === 'back') say = c.start - c.end > 10 ? T('離手後鏢頭翹高約 {0}°，之後壓下來。', c.start) : T('離手後鏢頭翹高約 {0}°。', c.start);
    else if (k === 'straight') say = T('鏢身和飛行方向最多差約 {0}°。', c.max);
    else if (k === 'straight?') say = T('後段很順，但離手後的前段看不清楚，不能確定。'); else say = T(c.early ? '鏢身方向的變化不夠明顯，沒辦法判讀。' : '離手後的前段看不清楚，沒辦法判讀。');
    if (k.startsWith('front')) seen.add('front'); if (k === 'back') seen.add('back');
    return { ok: k === 'straight', h: `${Draw.nth(i)}${T('：')}${T(Draw.FLY[k])}`, t: say + up };
  });
  if (S.info.fps < 100 && S.throws.some(t => t.fly.ok && /\?|unsure/.test(t.fly.cls.kind) && !Darts.measure(t).slow)) out.push({ ok: false, h: T('想看得更清楚'), t: T('請用慢動作拍，才看得到離手後的前段。') });
  if (seen.has('front')) out.push({ ok: false, h: T('翹鏢翼可以檢查'), t: T('握點是不是在重心前面，是不是太晚放鏢、手腕又太早動。') });
  if (seen.has('back')) out.push({ ok: false, h: T('翹鏢頭可以檢查'), t: T('握點是不是離重心太遠，握點以外的手指是不是太早放開。') });
  return out;
}

const bitmaps = new Map();
async function bmp(img) {
  if (bitmaps.has(img)) return bitmaps.get(img); const b = await createImageBitmap(img); bitmaps.set(img, b);
  if (bitmaps.size > 12) { const [k, o] = bitmaps.entries().next().value; bitmaps.delete(k); o.close(); } return b;
}
let drawId = 0;
// 大小兩個畫面：全身加骨架、手部放大。放鏢還沒確認時，大畫面先放手部，才看得清楚鏢離手的那一格
async function view(i) {
  const st = S, th = st.throws[cur], id = ++drawId, img = await bmp(th.frames[i].img); if (id !== drawId || S !== st) return;
  const rel = ph === 'rel', zoom = rel && (flip ?? !th.ok), draw = (cv, w, hand) => {
    cv.width = w; cv.height = Math.round(w * st.crop.h / st.crop.w); const g = cv.getContext('2d');
    if (!hand) return Draw.frame(g, img, th, i, st.crop, { x: 0, y: 0, w, h: cv.height }, Draw.COL[cur], shown().filter(k => k !== 'c'), [], st.std);
    const z = img.width / st.crop.w, p = th.frames[i].s, [, E, W] = Darts.ARM[th.side], wide = st.crop.w / st.crop.h, sw = Math.min(img.width, Darts.dist(p[E], p[W]) * z * 2.4 * Math.max(1, wide)), sh = sw / wide; // 手部不畫線，方便看手指
    g.drawImage(img, Math.max(0, Math.min(img.width - sw, (p[W].x - st.crop.x) * z - sw / 2)), Math.max(0, Math.min(img.height - sh, (p[W].y - st.crop.y) * z - sh * .62)), sw, sh, 0, 0, w, cv.height);
  };
  draw($('view'), 720, zoom); $('swap').hidden = !rel; $('swap').className = Darts.measure(th).dir > 0 ? 'r' : ''; if (rel) draw($('mini'), 400, !zoom);
}
function renderAll() {
  const act = document.activeElement, key = act?.dataset?.i !== undefined ? `#throws [data-i="${act.dataset.i}"]` : act?.dataset?.k ? `#phases [data-k="${act.dataset.k}"]` : ''; // 重畫後把鍵盤焦點放回原本的按鈕
  const ms = S.throws.map(Darts.measure), all = S.throws.every(t => t.ok), asStd = S.role === 'std', vs = S.std && Darts.versus(S.throws, S.std), notes = Darts.comments(ms, all), th = S.throws[cur], list = ns => ns.map(n => `<li class="${n.ok ? '' : 'w'}"><b>${n.h}</b>${n.t}</li>`).join('');
  const q = [...Darts.quality(S.throws, S.info.fps), ...S.q]; $('quality').innerHTML = q.map(() => '<div class="warn"></div>').join(''); [...$('quality').children].forEach((e, i) => e.textContent = T(...q[i].map(x => Array.isArray(x) ? x.join(T('、')) : x)));
  $('throws').innerHTML = S.throws.map((t, i) => `<button class="tab" style="--c:${Draw.COL[i]}" aria-pressed="${i === cur}" data-i="${i}"><i class="dot${t.ok ? ' ok">✓' : '">'}</i>${Draw.nth(i)}</button>`).join('');
  $('phases').innerHTML = Object.keys(PH).map(k => `<button class="tab" aria-pressed="${k === ph}" data-k="${k}">${T(PH[k])}<b>${Math.round(ms[cur].ang[k])}°</b></button>`).join('');
  $('scrub').max = th.frames.length - 1; $('scrub').value = th.idx[ph]; $('del').disabled = S.throws.length < 2;
  $('tbl').innerHTML = ms.map((m, i) => `<tr><td style="--c:${Draw.COL[i]}"><i class="dot"></i>${Draw.nth(i)}</td>${['set', 'tb', 'rel'].map(k => `<td>${Math.round(m.ang[k])}°</td>`).join('')}</tr>`).join('');
  const v = Darts.verdict(ms, all); $('sum').hidden = !v; $('sum').innerHTML = v ? `<h3>${v.h}</h3><p>${v.t}</p>${v.list.length ? `<ul>${v.list.map(([a, b]) => `<li><b>${a}${T('：')}</b>${b}</li>`).join('')}</ul>` : ''}${v.miss ? `<p class="dim">${v.miss}</p>` : ''}` : '';
  $('notes').innerHTML = list(notes);
  const [lo, hi] = limits(), at = th.idx[ph]; $('prev').disabled = at <= lo; $('next').disabled = at >= hi;
  $('pos').textContent = T('第 {0} 格，共 {1} 格。', at + 1, th.frames.length) + (at >= hi && ph !== 'rel' ? T('再往後要先調{0}。', T(PH[ph === 'set' ? 'tb' : 'rel'])) : at >= hi ? T('已經是最後一格。') : at <= lo && ph !== 'set' ? T('再往前要先調{0}。', T(PH[ph === 'rel' ? 'tb' : 'set'])) : '');
  // 同一顆按鈕跟著步驟變：確認這一鏢 → 全部確認後往下看結果
  $('ok').disabled = ph === 'rel' && th.ok && !all; $('ok').textContent = ph !== 'rel' ? T('回到放鏢') : all ? T('都確認好了，看結果 ↓') : th.ok ? T('第 {0} 鏢已確認', cur + 1) : T('第 {0} 鏢就是在這一格放鏢', cur + 1);
  // 選標準動作時，只留確認畫面，按鈕改成「用這一鏢當標準」
  $('rest').hidden = asStd; $('stdRow').hidden = !asStd; $('revT').textContent = T(asStd ? '選一鏢當標準動作' : '確認每一鏢'); $('revP').textContent = T(asStd ? '選一鏢，拉到鏢剛離開手指的那一格，再按下面的按鈕。架鏢和回拉也可以調。' : '自動抓的放鏢點可能差幾格。拉到鏢剛離開手指的那一格，再按確認。架鏢和回拉也可以調。'); if (asStd && ph === 'rel') { $('ok').disabled = false; $('ok').textContent = T('用第 {0} 鏢當標準動作', cur + 1); }
  $('vs').hidden = $('trkM').hidden = !vs; if (vs) $('vsNotes').innerHTML = Darts.versusNotes(vs, all).map(n => `<li class="n"><b>${n.h}</b>${n.t}</li>`).join('');
  $('ok').classList.toggle('main', ph === 'rel' && !th.ok); $('mk').classList.toggle('main', all && $('vout').hidden); // 主按鈕跟著步驟走：先確認，再做影片
  const seen = [T(S.side === 'R' ? '右手出鏢' : '左手出鏢'), T(ms[0].dir > 0 ? '從右側拍' : '從左側拍'), T(legs() ? '有拍到腳' : '沒拍到腳')]; $('seenT').textContent = seen.join(T('・')); $('hand').textContent = T(S.side === 'R' ? '改成左手' : '改成右手');
  $('bal').hidden = !legs(); if (legs()) $('balNotes').innerHTML = Darts.balance(ms).map(n => `<li class="n"><b>${n.h}</b>${n.t}</li>`).join('');
  $('fly').hidden = !S.flown; if (S.flown) { $('flyNotes').innerHTML = list(flyNotes()); }
  document.querySelectorAll('#trk input').forEach(e => { e.checked = shown().includes(e.value); }); document.querySelectorAll('#look button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === look));
  put('lookMsg', look === 'dark' ? '只有骨架和軌跡，不會出現真人和背景，適合分享。' : '會出現真人和背景。');
  $('cmpT').textContent = ms.length > 1 ? T(Draw.many(ms.length) + '比較圖') : T('軌跡圖'); clearTimeout(cmpTimer); $('dlp').removeAttribute('href'); const st = S;
  cmpTimer = setTimeout(() => { if (S !== st) return; if (S.flown) drawArc(); if (asStd) return; if (legs()) drawBal(); if (vs) { const cv = $('vsC'); cv.width = 720; cv.height = 730; const g = cv.getContext('2d'); g.fillStyle = '#211b10'; g.fillRect(0, 0, 720, 730); Draw.versus(g, vs, 20, 14, 680, ms[0].dir); } Draw.compare($('cmp'), ms, notes, shown(), S.throws, vs); $('cmp').toBlob(b => { if (cmpUrl) URL.revokeObjectURL(cmpUrl); cmpUrl = URL.createObjectURL(b); $('dlp').href = cmpUrl; $('dlp').download = T('飛鏢比較圖') + '.png'; }, 'image/png'); }, 400); // 停手後才畫，逐格調整才不會卡
  if (key) document.querySelector(key)?.focus({ preventScroll: true });
  view(at);
}
let cmpTimer = 0, cmpUrl = '', arcId = 0, balId = 0;
// 重心圖：上面是全身畫面加重心線，下面一鏢一排看重心落在兩腳的哪裡
async function drawBal() {
  const st = S, id = ++balId, k = st.throws.length - 1, th = st.throws[k], ms = st.throws.map(Darts.measure), img = await bmp(th.frames[th.idx.set].full); if (id !== balId || S !== st) return;
  const n = ms.length, h = Math.min(880, Math.round(720 * st.whole.h / st.whole.w)), cv = $('balC'); cv.width = 720; cv.height = h + 70 + n * 150; const c = cv.getContext('2d'); c.fillStyle = '#211b10'; c.fillRect(0, 0, 720, cv.height);
  Draw.standing(c, img, st.throws, ms, k, st.whole, fitBox(st.whole, { x: 0, y: 0, w: 720, h })); Draw.stances(c, ms, 20, h + 14, 680, 150, 33, 200);
}
// 飛行圖：上面是實際畫面加弧線，下面一鏢一排看鏢身方向
async function drawArc() {
  const st = S, id = ++arcId, ok = st.throws.filter(t => t.fly.ok), cv = $('arc'); cv.hidden = !ok.length; if (!ok.length) return;
  const k = st.throws.lastIndexOf(ok[ok.length - 1]), p = st.throws[k].fly.pts, img = await bmp(p[p.length - 1].img); if (id !== arcId || S !== st) return;
  const h = Math.round(720 * st.wide.h / st.wide.w); cv.width = 720; cv.height = h + 26 + ok.length * 118; const c = cv.getContext('2d'); c.fillStyle = '#211b10'; c.fillRect(0, 0, 720, cv.height);
  Draw.flight(c, img, st.throws, k, p.length - 1, st.wide, { x: 0, y: 0, w: 720, h }); Draw.strip(c, st.throws, 20, h + 18, 684, 118, 5, 33, 122);
}
function limits() { const { idx, frames } = S.throws[cur]; return ph === 'set' ? [0, idx.tb] : ph === 'tb' ? [idx.set, idx.rel - 1] : [idx.tb + 1, frames.length - 1]; }
function setIdx(i) {
  const th = S.throws[cur], [lo, hi] = limits(); i = Math.max(lo, Math.min(hi, i));
  if (ph === 'rel' && th.idx.rel !== i) th.ok = false; th.idx[ph] = i; renderAll();
}

// ── 影片輸出 ──
const fitBox = (r, a) => { const k = Math.min(a.w / r.w, a.h / r.h), w = r.w * k, h = r.h * k; return { x: a.x + (a.w - w) / 2, y: a.y + (a.h - h) / 2, w, h }; };
// 黑底骨架沒有真人畫面，範圍改成看得到的整個人。下面多留一點，手肘在最低處時角度數字才放得下
function bodyArea(st, feet) {
  const p = st.throws.flatMap(t => t.frames.filter((_, i) => i % 4 === 0 || i === t.idx.rel).flatMap(f => (feet ? [...Darts.DRAWN, ...Darts.FEET] : Darts.DRAWN).map(i => f.r[i]).filter(q => (q.v ?? 1) > .5))), xs = p.map(q => q.x), ys = p.map(q => q.y), f = st.throws[0].fore;
  const x0 = Math.min(...xs) - f * .5, x1 = Math.max(...xs) + f * .5, y0 = Math.min(...ys) - f * .8, y1 = Math.max(...ys) + f * .8; return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
async function makeVideo() {
  if (busy) return; busy = true; $('mk').disabled = true; $('out').hidden = false; $('vout').hidden = true; $('mkbar').hidden = false; $('mkbar').value = 0; put('mkmsg', '製作中，請讓這個畫面保持開著。'); $('mk').classList.remove('main'); $('out').scrollIntoView({ behavior: glide(), block: 'nearest' });
  let rec, stream;
  try {
    const cv = document.createElement('canvas'); cv.width = 720; cv.height = 1280; const c = cv.getContext('2d'), st = S, ts = st.throws, ms = ts.map(Darts.measure), dark = look === 'dark', on = shown(), com = on.includes('c'), vs = on.includes('m') && st.std && Darts.versus(ts, st.std), fly = on.includes('d') && ts.some(t => t.fly?.ok), M = Draw.many(ms.length);
    const type = ['video/mp4;codecs=avc1.640020', 'video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder?.isTypeSupported(t));
    if (!type || !cv.captureStream) throw new Bad('這個瀏覽器不能製作影片。請改用新版 Safari 或 Chrome，或先下載比較圖。');
    const top = s => { if (dark) Draw.headDark(c, 720, 1280, s); else { Draw.bg(c, 720, 1280); Draw.head(c, 720, s); } }, foot = s => Draw.text(c, T(s), 360, 1236, 20, Draw.DIM, 'center', 500);
    const area = dark ? bodyArea(st, com) : com ? st.whole : st.crop, box = fitBox(area, dark ? { x: 0, y: 90, w: 720, h: 1080 } : { x: 20, y: 168, w: 680, h: 800 }), wide = fly && fitBox(st.wide, { x: dark ? 0 : 20, y: 190, w: dark ? 720 : 680, h: 560 });
    // 時間表：架鏢快速帶過，放鏢前後逐格慢動作，放鏢停一下；有勾飛鏢就接著放飛行
    const tl = []; ts.forEach((th, k) => {
      const d = th.frames.slice(1).map((f, i) => f.t - th.frames[i].t), dense = d.filter(x => x < .1).length || 1, slow = Math.min(.14, Math.max(1 / 30, 4 / dense));
      th.frames.forEach((f, i) => { let s = (d[i] ?? .1) < .1 ? slow : .06; if (i === th.idx.rel) s = .9; if (i === th.frames.length - 1) s = .5; tl.push({ k, i, s }); });
      if (fly && th.fly?.ok) { const n = th.fly.pts.length; th.fly.pts.forEach((_, j) => tl.push({ k, j, s: j === n - 1 ? 1.8 : Math.min(.12, Math.max(1 / 30, 2.8 / n)) })); }
    });
    const dots = k => { ms.forEach((_, i) => { c.globalAlpha = i === k ? 1 : .35; Draw.dot(c, { x: 360 + (i - (ms.length - 1) / 2) * 44, y: 1170 }, 11, Draw.COL[i]); }); c.globalAlpha = 1; };
    const armPaint = async q => {
      const th = ts[q.k], img = dark ? null : await bmp(com ? th.frames[q.i].full : th.frames[q.i].img); top(`${Draw.nth(q.k)}　${Draw.phase(th, q.i)}`);
      Draw.frame(c, img, th, q.i, area, box, Draw.COL[q.k], on, ms.slice(0, q.k).map((m, i) => ({ paths: dark ? m.bones : m.paths, color: Draw.COL[i] })), st.std);
      if (!dark) { ['set', 'tb', 'rel'].forEach((n, j) => { const hit = q.i >= th.idx[n], x = 140 + j * 220; Draw.text(c, T(PH[n]), x, vs ? 1022 : 1040, 28, hit ? Draw.GOLD : Draw.OFF, 'center', 600, 200); Draw.text(c, hit ? Math.round(ms[q.k].ang[n]) + '°' : '–', x, vs ? 1086 : 1112, vs ? 56 : 62, hit ? Draw.INK : Draw.OFF, 'center', 700); if (vs && (n !== 'rel' || vs.rel !== 'none')) Draw.text(c, T('標準 {0}°', Math.round(st.std.a[j * Darts.PER])), x, 1126, 28, Draw.DIM, 'center', 600, 200); }); foot('側面 2D 估算・慢動作'); }
      dots(q.k);
    };
    const flyPaint = async q => {
      const f = ts[q.k].fly, p = f.pts[q.j], r = Math.round(p.rel), img = dark ? null : await bmp(p.img); top(`${Draw.nth(q.k)}　${T('飛鏢飛行')}`); Draw.flight(c, img, ts, q.k, q.j, st.wide, wide);
      const y = wide.y + wide.h + (1010 - wide.y - wide.h) / 2; Draw.gauge(c, 360, y, 520, p.rel, f.dir, Draw.COL[q.k]); Draw.text(c, r > 2 ? T('鏢頭高 {0}°', r) : r < -2 ? T('鏢頭低 {0}°', -r) : T('順著飛行方向'), 360, 1060, 44, Draw.INK, 'center', 700, 640);
      if (q.j === f.pts.length - 1) Draw.text(c, T(Draw.FLY[f.cls.kind]), 360, 1124, 40, Draw.GOLD, 'center', 700, 640); foot('虛線是飛行方向'); dots(q.k);
    };
    const paint = q => q.j === undefined ? armPaint(q) : flyPaint(q), ends = [];
    // 片尾：黑底把每一鏢的手臂疊在一起動，真人畫面版放軌跡和角度表；有飛鏢再加一頁飛行比較
    if (dark && ts.length > 1) ends.push([5.5, e => {
      top(T(M + '疊在一起比')); const k = box.w / area.w, m = p => ({ x: box.x + (p.x - area.x) * k, y: box.y + (p.y - area.y) * k }), u = Math.min(1, e / 4.3);
      ts.map((th, i) => [th, i, Draw.at(th, th.frames[th.idx.rel].t + (-1.8 + 2.2 * u) * ms[i].swing)]).forEach(([th, i, f]) => {
        const z = th.fore * k / 125, n = th.frames.indexOf(f); if (i === 0) Draw.mech(c, f.r, m, th.side, z, Draw.COL[0], false, com); Draw.arms(on).forEach(a => { c.globalAlpha = .75; Draw.trace(c, th.frames.slice(th.idx.set, Math.min(n, th.idx.rel) + 1).map(q => m(q.rt[a])), a, Draw.COL[i], 5 * z); c.globalAlpha = 1; }); if (i) Draw.mech(c, f.r, m, th.side, z, Draw.COL[i], true);
      }); ts.forEach((_, i) => { const x = 360 + (i - (ts.length - 1) / 2) * 190; Draw.dot(c, { x: x - 52, y: 1192 }, 10, Draw.COL[i]); Draw.text(c, Draw.nth(i), x - 34, 1202, 28, Draw.INK, 'left', 600, 120); });
    }]);
    else ends.push([4.5, e => { top(Draw.arms(on).length ? Draw.title(ms.length) : T('手肘角度（估算）')); Draw.paths(c, ms, { x: 28, y: 200, w: 664, h: 640 }, Math.min(1, e / 1.5), on); Draw.table(c, ms, 28, 940, 664); foot('側面 2D 估算'); }]);
    if (vs) ends.push([6, () => { top(T('和標準動作比較')); Draw.versusPage(c, vs, Darts.versusNotes(vs, ts.every(t => t.ok)), ms[0].dir); foot('側面 2D 估算'); }]);
    if (com) ends.push([4.5, () => { top(T('身體重心')); Draw.stances(c, ms, 28, 300, 664, 210, 32, 200); foot('側面 2D 估算'); }]);
    if (fly) ends.push([4.5, () => { top(T('飛鏢飛行')); Draw.arcs(c, ts, { x: 28, y: 190, w: 664, h: 300 }); const y0 = 560; Draw.strip(c, ts, 28, y0, 664, 170, 6, 28, 130); let r = 0; ts.forEach(t => { if (t.fly?.ok) Draw.text(c, T(Draw.FLY[t.fly.cls.kind]), 28, y0 + r++ * 170 + 128, 27, Draw.GOLD, 'left', 700, 126); }); foot('虛線是飛行方向，數字是鏢頭高或低幾度'); }]);
    const total = tl.reduce((s, q) => s + q.s, 0) + ends.reduce((s, q) => s + q[0], 0);
    await paint(tl[0]); stream = cv.captureStream(30); rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 7e6 }); const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    const ended = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = () => no(new Error('rec')); }); rec.start(1000);
    const t0 = performance.now(); let at = 0;
    for (const q of tl) { await paint(q); at += q.s; $('mkbar').value = at / total; const w = t0 + at * 1000 - performance.now(); if (w > 0) await wait(w); }
    for (const [len, draw] of ends) { const o0 = performance.now(); for (let e = 0; e < len; e = (performance.now() - o0) / 1000) { draw(e); $('mkbar').value = Math.min(1, (at + e) / total); await wait(33); } at += len; }
    rec.stop(); await ended; if (st !== S) return;
    const base = type.split(';')[0], ext = base === 'video/mp4' ? 'mp4' : 'webm', blob = new Blob(chunks, { type: base }), u = URL.createObjectURL(blob); urls.push(u); S.video = blob;
    $('res').src = u; $('dlv').href = u; $('dlv').download = `${T('飛鏢動作分析')}.${ext}`; $('vout').hidden = false; $('mkbar').hidden = true; put('mkmsg', ext === 'mp4' ? '完成了。' : '完成了。這個瀏覽器做出來的是 WebM 格式，有些 App 可能打不開。');
    const f = new File([blob], `dart-analysis.${ext}`, { type: base }), can = navigator.canShare?.({ files: [f] }); $('share').hidden = !can; $('share').onclick = () => navigator.share({ files: [f] }).catch(() => {});
  } catch (e) { if (!(e instanceof Bad)) console.error(e); $('mkbar').hidden = true; put('mkmsg', e instanceof Bad ? e.message : '影片製作失敗，請再試一次。'); }
  finally { stream?.getTracks().forEach(t => t.stop()); busy = false; $('mk').disabled = false; if (S && !$('review').hidden) renderAll(); }
}

// 使用人數：每台裝置第一次分析成功時加 1，只送出「加 1」這件事。計數服務連不上時就不顯示，不影響分析
const COUNTER = 'https://abacus.jasoncameron.dev', COUNT_KEY = 'milu-darts-analyzer/users', PUBLIC = location.hostname.endsWith('github.io');
async function counter(action) {
  if (!PUBLIC) return;
  try {
    const r = await fetch(`${COUNTER}/${action}/${COUNT_KEY}`, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout?.(8000) }); if (!r.ok) return;
    const n = Number((await r.json()).value); if (action === 'hit') localStorage.setItem('counted', '1');
    if (Number.isFinite(n) && n >= 0) { put('users', '已有 {0} 人使用', n.toLocaleString('en-US')); $('users').hidden = false; }
  } catch {}
}
function countOnce() { try { if (localStorage.getItem('counted')) return; } catch { return; } counter('hit'); }
counter('get');
// 在 LINE、Facebook、Instagram 等 App 內建瀏覽器裡，才多顯示詳細提醒
$('inapp').hidden = !/\bLine\/|FBAN|FBAV|FB_IAB|Instagram|MicroMessenger/i.test(navigator.userAgent);
const reset = () => { job++; S = prior = null; sleep(); show('start'); scrollTo(0, 0); };
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) run(f); };
const leave = () => role ? openPair() : reset(); $('again1').onclick = $('again2').onclick = leave;
// 兩支影片比較：先選標準動作，再選自己的影片
$('pairOpen').onclick = openPair; $('pairBack').onclick = () => { role = null; reset(); }; $('stdNo').onclick = openPair;
[['stdFile', 'std'], ['myFile', 'mine']].forEach(([id, as]) => { $(id).onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) run(f, { as }); }; });
$('stdDel').onclick = () => { if (!confirm(T('要刪掉標準動作嗎？'))) return; std = null; try { localStorage.removeItem('da.std'); } catch {} pairPage(); };
$('toStd').onclick = () => { if (std && !confirm(T('已經有標準動作了，要換成這一鏢嗎？'))) return; saveStd(S.throws[cur]); put('toStdMsg', '第 {0} 鏢存成標準動作了。下次選「兩支影片比較」就能直接比。', cur + 1); $('toStdMsg').hidden = false; };
// 正在補看飛鏢飛行時取消，回到已經分析好的結果，不用整支重來
$('cancel').onclick = () => { if (prior) { job++; sleep(); back(); return; } if (!S) return leave(); job++; sleep(); S.flown = false; S.throws.forEach(t => { delete t.fly; }); noFly(); results(); };
$('throws').onclick = e => { const b = e.target.closest('button'); if (b) { cur = +b.dataset.i; flip = null; renderAll(); } };
$('phases').onclick = e => { const b = e.target.closest('button'); if (b) { ph = b.dataset.k; flip = null; renderAll(); } };
$('scrub').oninput = e => setIdx(+e.target.value); $('prev').onclick = () => setIdx(S.throws[cur].idx[ph] - 1); $('next').onclick = () => setIdx(S.throws[cur].idx[ph] + 1);
$('swap').onclick = () => { flip = !(flip ?? !S.throws[cur].ok); view(S.throws[cur].idx[ph]); };
$('ok').onclick = () => {
  if (ph !== 'rel') ph = 'rel'; else if (S.role === 'std') { saveStd(S.throws[cur]); return openPair(); } else if (S.throws.every(t => t.ok)) return $('result').scrollIntoView({ behavior: glide() }); else { S.throws[cur].ok = true; const n = S.throws.findIndex(t => !t.ok); if (n >= 0) cur = n; }
  flip = null; renderAll();
};
$('hand').onclick = switchHand;
$('del').onclick = () => { if (!confirm(T('要刪掉第 {0} 鏢嗎？刪掉後要重新分析才能找回來。', cur + 1))) return; S.throws.splice(cur, 1); cur = 0; renderAll(); };
$('trk').onchange = e => {
  const k = e.target.value; $('trkMsg').hidden = true; if (k === 'c' && !legs()) { e.target.checked = false; put('trkMsg', '這支影片沒拍到腳，算不出重心。想看重心，請從頭拍到腳，手機放正。'); $('trkMsg').hidden = false; return; }
  const next = shown().filter(p => p !== k); if (e.target.checked) next.push(k);
  if (!next.length) { e.target.checked = true; put('trkMsg', '至少要留一個。'); $('trkMsg').hidden = false; return; }
  parts = parts.includes('c') && !legs() ? [...next, 'c'] : next; keep.set('parts', parts.filter(p => p !== 'd' && p !== 'm').join('') || 'w'); if (k === 'd' && e.target.checked && !S.flown) return addFlights(); flip = false; renderAll();
};
$('look').onclick = e => { const b = e.target.closest('button'); if (b) { look = b.dataset.v; keep.set('look', look); renderAll(); } };
$('mk').onclick = makeVideo;
// 語言切換：按鈕和飛鏢特訓室一樣放在頁面下方
$('lang').innerHTML = I18N.LANGS.map(l => `<button lang="${I18N.CODE[l]}" data-l="${l}">${I18N.names[l]}</button>`).join('');
$('lang').onclick = e => { const b = e.target.closest('button'); if (b) I18N.set(b.dataset.l); };
I18N.on(() => { document.querySelectorAll('#lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === I18N.lang)); LIVE.forEach(id => { const m = $(id)._m; if (m) put(id, m[0], ...m[1]); }); if (S && !$('review').hidden) renderAll(); if (!$('pair').hidden) pairPage(); });
I18N.start();
window.dartsTest = { Darts, run, makeVideo, addFlights, openPair, get S() { return S; }, get std() { return std; }, set std(v) { std = v; }, set look(v) { look = v; }, set parts(v) { parts = v; } };
}
