// 介面語言（中文／English／日本語）。和飛鏢特訓室同一套做法：中文原文當字典的鍵，
// 程式裡用 T('第 {0} 鏢', 1) 取得目前語言。這裡切換時不重新載入網頁，分析到一半的結果才不會不見
(() => {
  const root = document.documentElement, KEY = 'da.lang', LANGS = ['zh', 'en', 'ja'], CODE = { zh: 'zh-Hant', en: 'en', ja: 'ja' };
  const dict = {}, spots = [], subs = [];
  let lang = null;
  try { lang = localStorage.getItem(KEY) || localStorage.getItem('gt.lang'); } catch {} // 沒選過就沿用在特訓室選的語言
  if (!LANGS.includes(lang)) { const n = (navigator.language || 'zh').toLowerCase(); lang = n.startsWith('zh') ? 'zh' : n.startsWith('ja') ? 'ja' : 'en'; }
  const has = s => Object.prototype.hasOwnProperty.call(dict, s), tr = s => I18N.lang === 'zh' || !has(s) ? s : dict[s][I18N.lang === 'en' ? 0 : 1] ?? s;
  // 記下網頁上每一段固定文字的中文原文，之後切換語言時直接換掉
  function scan() {
    const w = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const n = w.currentNode, s = n.nodeValue.trim(); if (s && has(s) && !/^(SCRIPT|STYLE)$/.test(n.parentNode.nodeName)) spots.push([s, v => { n.nodeValue = v; }, n.nodeValue]); }
    document.querySelectorAll('[aria-label],[title]').forEach(e => { for (const a of ['aria-label', 'title']) { const s = e.getAttribute(a); if (s && has(s)) spots.push([s, v => e.setAttribute(a, v), s]); } });
  }
  function apply() { root.lang = CODE[I18N.lang]; for (const [s, put, full] of spots) put(full.replace(s, () => tr(s))); subs.forEach(f => f()); }
  const I18N = window.I18N = {
    lang, LANGS, CODE, names: { zh: '中文', en: 'English', ja: '日本語' }, has,
    add(d) { Object.assign(dict, d); },
    on(f) { subs.push(f); },
    start() { scan(); apply(); root.classList.remove('tr'); },
    set(l) { if (!LANGS.includes(l) || l === I18N.lang) return; I18N.lang = l; try { localStorage.setItem(KEY, l); } catch {} apply(); }
  };
  window.T = (s, ...a) => tr(s).replace(/\{(\d)\}/g, (_, i) => a[i] ?? '');
  root.lang = CODE[lang]; if (lang !== 'zh') root.classList.add('tr'); // 翻好之前先不顯示，畫面才不會跳動
  addEventListener('load', () => root.classList.remove('tr')); // 字典沒下載到也要看得到中文
})();
