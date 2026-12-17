import './style.css';
import { fixBrokenWords, decodeBuffer, makeToTraditional, OPENCC_TARGET, parseDict, makeDict } from './convert.js';

const APP_VERSION = '1.4.0';
const DICT_KEY = 'novelcleaner.customDict';
const DICT_EXAMPLE = '# 一行一條：原文=改成（# 開頭是註解）\n# 罗峰=羅峰      ← 人名固定寫法（原文寫簡體或繁體都可以）\n# 皇後=皇后      ← 修正轉錯的字\n# 只=只          ← 左右一樣＝這個詞不要轉換';

function loadDict() { try { return localStorage.getItem(DICT_KEY) || ''; } catch { return ''; } }
function saveDict(text) { try { localStorage.setItem(DICT_KEY, text); } catch {} }

const state = {
  file: null,
  files: [],
  batchResults: [],
  raw: '',
  clean: '',
  title: '',
  author: '',
  mode: 'tw',
  output: 'txt',
  paragraphMax: 220,
  dict: loadDict(),
  stats: null,
  opts: {
    removeAds: true,
    removeSeparators: true,
    fixBrokenWords: true,
    convertTraditional: true,
    dedupeChapterTitles: true,
    removeFrontMatter: true,
    normalizeSpacing: true,
    repairBrokenLines: true,
    normalizeBrackets: true,
    extractChapterMarkers: true,
    removeChapterFooters: true,
    splitBracketBlocks: true,
    splitLongParagraphs: false,
    splitDialogueParagraphs: true,
  },
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let activeConverter = null;
let converterCache = null;

function render() {
  $('#app').innerHTML = `
  <main class="wrap">
    <section class="hero"><div class="logo">📚</div><div><h1>轉書坊</h1><p>TXT/MD 小說前處理 · 批次最多 5 檔 · 修章名 · 去廣告 · 轉繁體 · 匯出 TXT · v${APP_VERSION}</p></div></section>
    <section class="card"><div class="actions"><button class="ghost" id="forceRefresh" type="button">⟳ 強制刷新快取／更新程式</button><span class="hint">重新載入會清空尚未下載的處理結果；不會刪除原始小說檔案。</span></div></section>
    <section class="card"><div class="sec-title">01 上傳小說檔案</div>
      <div class="drop" id="drop"><div><div style="font-size:42px">📄</div><p class="hint">支援 TXT / MD · UTF‑8 / Big5 / GB18030 · 可一次選 1–5 檔</p><label class="filebtn">選擇檔案<input id="file" type="file" multiple accept=".txt,.md,text/plain,text/markdown"></label><p id="fname" class="hint">${fileSummary()}</p>${batchListHtml()}</div></div>
    </section>
    <section class="card"><div class="sec-title">02 書籍資訊</div>
      <div class="grid two"><label>書名<input class="textin" id="title" value="${esc(state.title)}" placeholder="留空自動使用檔名 / 內文標題"></label><label>作者<input class="textin" id="author" value="${esc(state.author)}" placeholder="選填；可自動從 作者： 擷取"></label></div>
    </section>
    <section class="card"><div class="sec-title">03 處理選項</div><div class="opts">${optRows()}</div>
      <div class="grid two" style="margin-top:12px"><label>長段落檢查門檻<input class="textin" id="paragraphMax" type="number" min="120" max="800" step="20" value="${state.paragraphMax}"></label><p class="hint">預設不硬切句子，只標記過長段落；如果要自動切，才打開「長段落自動切分」。</p></div><div class="seg" style="margin-top:12px"><button data-mode="tw" class="${state.mode==='tw'?'on':''}">台灣用詞</button><button data-mode="hk" class="${state.mode==='hk'?'on':''}">香港用詞</button><button data-mode="std" class="${state.mode==='std'?'on':''}">標準繁體</button></div>
    </section>
    <section class="card"><div class="sec-title">03-2 自訂詞庫</div>
      <p class="hint">人名、專有名詞固定寫法，或擋掉某個轉換。一行一條「原文=改成」，存在這台裝置的瀏覽器裡，下次打開還在。內文、書名和檔名都會套用。</p>
      <textarea class="dict" id="dictText" spellcheck="false" placeholder="${esc(DICT_EXAMPLE)}">${esc(state.dict)}</textarea>
      <div class="dict-actions"><span class="hint" id="dictCount">${dictCountText()}</span><label class="filebtn ghost">匯入 TXT<input id="dictImport" type="file" accept=".txt,text/plain" hidden></label><button class="ghost" id="dictExport" type="button" ${state.dict.trim()?'':'disabled'}>匯出 TXT</button></div>
    </section>
    <section class="card"><div class="sec-title">04 輸出格式</div><div class="seg"><button data-output="txt" class="${state.output==='txt'?'on':''}">處理後 TXT</button><button data-output="epub" class="${state.output==='epub'?'on':''}">HTML（過渡）</button></div></section>
    <section class="card"><div class="actions"><button class="primary" id="run">⚡ ${state.files.length > 1 ? `批次處理 ${state.files.length} 檔` : '開始處理'}</button><button class="ghost" id="downloadTxt" ${state.clean?'':'disabled'}>${state.batchResults.length > 1 ? '下載全部 TXT' : '下載 TXT'}</button><button class="ghost" id="downloadEpub" ${state.clean && state.batchResults.length <= 1?'':'disabled'}>下載 HTML</button></div>${statsHtml()}</section>
    <section class="card"><div class="sec-title">05 處理紀錄</div><div class="log" id="log">${state.stats ? esc(state.stats.log.join('\n')) : '尚未處理。'}</div></section>
    <section class="card"><div class="sec-title">06 預覽</div><textarea readonly>${esc(state.clean.slice(0, 12000))}</textarea><p class="hint">預覽最多顯示前 12,000 字；下載會輸出完整內容。</p></section>
  </main>`;
  bind();
}

function dictCountText() {
  const n = parseDict(state.dict).length;
  return n ? `目前 ${n} 條規則` : '目前沒有規則';
}

async function importDict(file) {
  if (!file) return;
  const text = decodeBuffer(await file.arrayBuffer());
  const merged = [state.dict.trim(), text.trim()].filter(Boolean).join('\n');
  state.dict = merged + '\n';
  saveDict(state.dict);
  render();
}

function exportDict() {
  const blob = new Blob([state.dict], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '轉書坊自訂詞庫.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function fileSummary() {
  if (!state.files.length) return state.file ? esc(state.file.name) : '尚未選擇檔案';
  return `已選 ${state.files.length} 檔：${state.files.map(x => esc(x.file.name)).join('、')}`;
}

function batchListHtml() {
  if (!state.files.length && !state.batchResults.length) return '';
  const rows = (state.batchResults.length ? state.batchResults : state.files).map((item, idx) => {
    const name = item.file?.name || item.name || `第 ${idx + 1} 檔`;
    const stats = item.stats ? ` · ${item.stats.outChars.toLocaleString()} 字 · ${item.stats.chapters} 章` : '';
    const status = item.clean ? '<span class="ok">已處理</span>' : '<span class="warn">待處理</span>';
    return `<div class="batch-row"><b>${idx + 1}. ${esc(name)}</b><span>${status}${stats}</span></div>`;
  }).join('');
  return `<div class="batch-list">${rows}</div>`;
}

function optRows() {
  const defs = [
    ['removeAds','廣告與網站名過濾','移除爬蟲網站插入的廣告、網址、熱門書名堆疊與閱讀提示'],
    ['removeSeparators','分隔線清除','移除 ===、---、~~~、＊ 等純符號行'],
    ['fixBrokenWords','修復拆字詞彙','修正「衤果→裸、谷欠→欲、氵去→法、身寸→射」等避審拆字；會避開「山谷欠缺、女干部、路口交叉」這類正常詞'],
    ['convertTraditional','簡體→繁體轉換','OpenCC 轉換：台灣用詞＝台灣字形＋安全詞表（軟體、網路、影片…，不會把「的士兵」轉成「計程車兵」）；另有香港、標準繁體；書名與下載檔名也會一起轉繁體'],
    ['dedupeChapterTitles','重複章節名稱清理','處理圖三到圖五那種同章名、日期、作者、空白頁重複問題'],
    ['removeFrontMatter','移除章節前雜訊','刪除章名後緊接的日期、作者、來源、空白 metadata 行'],
    ['normalizeSpacing','空白與段落整理','合併過多空行、整理全形空白與標點周圍空格'],
    ['repairBrokenLines','錯誤換行修復','把被硬切成多行的同一段文字合併，避免一句話被切碎'],
    ['normalizeBrackets','括號正規化','對話引號 “ ” 改「 」、次引號改『 』、小括號改全形（）、系統訊息 [ ] 改【 】（純數字註腳保留）'],
    ['extractChapterMarkers','內文夾帶章名擷取','把夾在內文行裡的「短前綴＋第N章＋標題（序號）」標記切出來獨立成章名行，避免整段章節併成一坨；同時排除「第N回合」這類內文句子誤判'],
    ['removeChapterFooters','章末重複頁尾移除','移除每章結尾與下一章同名的重錄標題行（英文書名 Chapter N／書名第N章 Episode…），夾在句尾的只切標記、不動內文'],
    ['splitBracketBlocks','連續括號區塊分段（預設開）','將相連的【…】【…】系統訊息逐則分段、場景窗格的類別／難度／通關條件等欄位各自成段，開頭系統訊息後接的敘述也獨立成段'],
    ['splitLongParagraphs','長段落自動切分（預設關）','只在你明確打開時，才依標點把超長段落切開；平常只檢查不硬切'],
    ['splitDialogueParagraphs','對話段落整理','只針對引號對話與「某某說道」這類明顯邊界補分行，避免整頁黏成一段'],
  ];
  return defs.map(([k,t,d]) => `<div class="opt"><div><b>${t}</b><span>${d}</span></div><label class="sw"><input type="checkbox" data-opt="${k}" ${state.opts[k]?'checked':''}><span class="knob"></span></label></div>`).join('');
}

function statsHtml() {
  if (!state.stats) return '<p class="hint">會顯示刪除廣告、分隔線、重複章名、章節數與字數變化。</p>';
  const s = state.stats;
  return `<div class="stats"><div class="stat"><b>${s.chapters}</b><span>章節</span></div><div class="stat"><b>${s.removedAds}</b><span>廣告</span></div><div class="stat"><b>${s.removedDupes}</b><span>重複章名</span></div><div class="stat"><b>${s.splitParagraphs}</b><span>切段</span></div><div class="stat"><b>${s.mergedLines}</b><span>併行</span></div><div class="stat"><b>${s.suspiciousParagraphs}</b><span>待檢</span></div><div class="stat"><b>${s.outChars}</b><span>輸出字數</span></div></div>`;
}

function bind() {
  $('#file')?.addEventListener('change', e => loadFiles(e.target.files));
  const drop = $('#drop');
  drop?.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag'); });
  drop?.addEventListener('dragleave', () => drop.classList.remove('drag'));
  drop?.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('drag'); loadFiles(e.dataTransfer.files); });
  $('#title')?.addEventListener('input', e => state.title = e.target.value);
  $('#author')?.addEventListener('input', e => state.author = e.target.value);
  $('#paragraphMax')?.addEventListener('input', e => state.paragraphMax = Number(e.target.value) || 220);
  $$('[data-opt]').forEach(i => i.addEventListener('change', e => state.opts[e.target.dataset.opt] = e.target.checked));
  $$('[data-mode]').forEach(b => b.addEventListener('click', () => { state.mode = b.dataset.mode; render(); }));
  $$('[data-output]').forEach(b => b.addEventListener('click', () => { state.output = b.dataset.output; render(); }));
  $('#run')?.addEventListener('click', processNovel);
  $('#downloadTxt')?.addEventListener('click', () => downloadText());
  $('#downloadEpub')?.addEventListener('click', () => downloadEpub());
  $('#forceRefresh')?.addEventListener('click', forceRefreshApp);
  $('#dictText')?.addEventListener('input', e => { state.dict = e.target.value; saveDict(state.dict); const c = $('#dictCount'); if (c) c.textContent = dictCountText(); const x = $('#dictExport'); if (x) x.disabled = !state.dict.trim(); });
  $('#dictImport')?.addEventListener('change', e => importDict(e.target.files[0]));
  $('#dictExport')?.addEventListener('click', exportDict);
}

async function forceRefreshApp() {
  if (!confirm('強制刷新會重新載入轉書坊，未下載的處理結果將消失。要繼續嗎？')) return;
  const button = $('#forceRefresh');
  if (button) { button.disabled = true; button.textContent = '更新中…'; }
  const appPath = new URL('.', document.baseURI).pathname;
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.filter(reg => new URL(reg.scope).pathname.startsWith(appPath)).map(reg => reg.unregister()));
    }
    if ('caches' in window) {
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        const requests = await cache.keys();
        await Promise.all(requests.filter(req => { const url = new URL(req.url); return url.origin === location.origin && url.pathname.startsWith(appPath); }).map(req => cache.delete(req)));
      }
    }
  } catch (error) {
    alert(`清除程式快取失敗：${error.message}`);
    if (button) { button.disabled = false; button.textContent = '⟳ 強制刷新快取／更新程式'; }
    return;
  }
  const url = new URL(location.href);
  url.searchParams.set('_force_refresh', String(Date.now()));
  location.replace(url.href);
}

async function loadFiles(fileList) {
  const selected = [...(fileList || [])].filter(f => /\.(txt|md)$/i.test(f.name) || /^text\//.test(f.type));
  if (!selected.length) return;
  if (selected.length > 5) alert('批次處理最多 5 個檔案；已自動取前 5 個。');
  const files = selected.slice(0, 5);
  const loaded = [];
  for (const file of files) {
    const buf = await file.arrayBuffer();
    const raw = decodeBuffer(buf);
    const author = raw.match(/作者[：: ]+([^\n\r]{1,30})/);
    loaded.push({
      file, raw,
      title: file.name.replace(/\.(txt|md)$/i, ''),
      author: author ? author[1].trim() : '',
      clean: '', stats: null,
    });
  }
  state.files = loaded;
  state.file = loaded[0].file;
  state.raw = loaded[0].raw;
  state.title = loaded.length === 1 ? loaded[0].title : '';
  state.author = loaded.length === 1 ? loaded[0].author : '';
  state.clean = '';
  state.stats = null;
  state.batchResults = [];
  render();
}

async function processNovel() {
  if (!state.raw && !state.files.length) return alert('請先選擇 TXT / MD 檔案');
  const targets = state.files.length ? state.files : [{ file: state.file, raw: state.raw, title: state.title || state.file?.name?.replace(/\.(txt|md)$/i, '') || 'novel', author: state.author }];
  const results = [];
  for (const item of targets.slice(0, 5)) {
    const title = targets.length === 1 ? (state.title || item.title) : item.title;
    const author = targets.length === 1 ? (state.author || item.author) : item.author;
    const result = await processRawNovel(item.raw, item.file, title, author);
    // 書名、作者也轉繁體，下載檔名才不會是簡體（閱讀器遇到簡體檔名可能顯示不出來）
    const titleOut = convertMeta(title);
    const authorOut = convertMeta(author);
    results.push({ ...item, ...result, title: titleOut, author: authorOut });
  }
  state.batchResults = results;
  state.file = results[0].file;
  state.raw = results[0].raw;
  state.title = results.length === 1 ? results[0].title : '';
  state.author = results.length === 1 ? results[0].author : '';
  state.clean = results[0].clean;
  state.stats = results.length === 1 ? results[0].stats : aggregateStats(results);
  render();
}

function convertMeta(s) {
  if (!s) return s;
  const dict = makeDict(parseDict(state.dict));
  let out = dict.protect(s);
  if (state.opts.convertTraditional) out = toTraditional(out);
  return dict.finish(out);
}

async function processRawNovel(raw, file, title, author) {
  const log = [];
  let lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const before = lines.join('\n').length;
  const stats = { chapters: 0, removedAds: 0, removedSeparators: 0, removedDupes: 0, removedFront: 0, mergedLines: 0, splitParagraphs: 0, suspiciousParagraphs: 0, outChars: 0, log };
  log.push(`讀入：${file?.name || title || '文字'}，${before.toLocaleString()} 字`);

  lines = lines.map(l => l.replace(/\u00a0/g, ' ').replace(/[ \t]+$/g, ''));
  if (state.opts.removeAds) lines = removeAds(lines, stats);
  if (state.opts.removeSeparators) lines = removeSeparators(lines, stats);
  const dict = makeDict(parseDict(state.dict));
  if (dict.size) lines = lines.map(dict.protect);
  if (state.opts.fixBrokenWords) lines = lines.map(fixBrokenWords);
  if (state.opts.convertTraditional) {
    activeConverter = await getOpenCCConverter();
    lines = lines.map(toTraditional);
    log.push(`已使用 OpenCC 轉換為${state.mode === 'hk' ? '香港繁體' : state.mode === 'std' ? '標準繁體' : '台灣繁體'}`);
  }
  if (dict.size) {
    lines = lines.map(dict.finish);
    log.push(`已套用自訂詞庫：${dict.size} 條規則，替換 ${dict.stats.count.toLocaleString()} 處`);
  }
  if (state.opts.normalizeBrackets) lines = normalizeBrackets(lines, log);
  if (state.opts.extractChapterMarkers) lines = extractEmbeddedChapterMarkers(lines, log);
  if (state.opts.removeChapterFooters) lines = removeChapterFooters(lines, log);
  if (state.opts.normalizeSpacing) lines = normalizeSpacing(lines);
  if (state.opts.repairBrokenLines) lines = repairBrokenLines(lines, stats);
  if (state.opts.dedupeChapterTitles || state.opts.removeFrontMatter) lines = cleanChapters(lines, stats);
  if (state.opts.splitBracketBlocks || state.opts.splitDialogueParagraphs || state.opts.splitLongParagraphs) lines = adjustParagraphs(lines, stats);
  if (state.opts.normalizeSpacing) lines = normalizeSpacing(lines);

  const txt = lines.join('\n').trim() + '\n';
  stats.chapters = lines.filter(isChapterTitle).length;
  stats.outChars = txt.length;
  stats.log.push(`輸出：${stats.outChars.toLocaleString()} 字，偵測 ${stats.chapters} 章`);
  if (stats.removedFront) stats.log.push(`已移除章節前 metadata / 空白頁：${stats.removedFront} 行`);
  if (stats.mergedLines) stats.log.push(`已合併疑似錯誤換行：${stats.mergedLines} 行`);
  if (stats.splitParagraphs) stats.log.push(`已切分過長／對話段落：${stats.splitParagraphs} 段`);
  if (stats.suspiciousParagraphs) stats.log.push(`仍有偏長段落需人工檢查：${stats.suspiciousParagraphs} 段`);
  return { clean: txt, stats };
}

function aggregateStats(results) {
  const totals = { chapters: 0, removedAds: 0, removedSeparators: 0, removedDupes: 0, removedFront: 0, mergedLines: 0, splitParagraphs: 0, suspiciousParagraphs: 0, outChars: 0, log: [] };
  for (const r of results) {
    for (const k of ['chapters','removedAds','removedSeparators','removedDupes','removedFront','mergedLines','splitParagraphs','suspiciousParagraphs','outChars']) totals[k] += r.stats[k] || 0;
    totals.log.push(`【${r.file?.name || r.title}】`);
    totals.log.push(...r.stats.log);
  }
  totals.log.unshift(`批次完成：${results.length} 檔`);
  return totals;
}

const AD_KEYWORD_STACK = [
  '武動乾坤', '武动乾坤', '聖王', '圣王', '造神', '將夜', '将夜',
  '殺神', '杀神', '神印王座', '求魔', '傲世九重天', '最強棄少',
  '最强弃少', '大周皇族',
];

function removeAds(lines, stats) {
  const targetedPatterns = [
    /在?一一看.{0,8}無.{0,5}錯版本[！!]?/g,
    /在?一一看.{0,8}无.{0,5}错版本[！!]?/g,
  ];
  const patterns = [
    /https?:\/\//i,/www\./i,/\.com|\.net|\.org|\.tw|\.cn/i,
    /請收藏|请收藏|收藏本站|加入書架|加入书架/i,
    /最新網址|最新网址|最新地址|最新域名|備用域名|备用域名|本站域名|首發域名|首发域名/i,
    /手機閱讀|手机阅读|無彈窗|无弹窗|免費閱讀|免费阅读|全文閱讀|全文阅读/i,
    /本章未完|點擊下一頁|点击下一页|下一章|上一章/i,
    /天才一秒記住|天才一秒钟记住|app下載|app下载|下載APP|下载APP/i,
    /筆趣閣|笔趣阁|起點中文|起点中文|番茄小說|番茄小说/i,
    /飄天|飘天|piaotian|ptwx|69書吧|69书吧|六九書吧|六九书吧|69shu|69shuba|69zw|69txt/i,
  ];
  const out = [];
  for (const line of lines) {
    let candidate = line;
    for (const pattern of targetedPatterns) candidate = candidate.replace(pattern, '');
    if (patterns.some(p => p.test(candidate))) { stats.removedAds++; continue; }
    const cleaned = removeAdKeywordStacks(candidate);
    if (cleaned !== line) stats.removedAds++;
    if (cleaned.trim()) out.push(cleaned);
  }
  return out;
}

function removeAdKeywordStacks(line) {
  let text = line;
  for (let guard = 0; guard < 8; guard++) {
    const hits = [];
    for (const kw of AD_KEYWORD_STACK) {
      let pos = text.indexOf(kw);
      while (pos !== -1) {
        hits.push({ kw, start: pos, end: pos + kw.length });
        pos = text.indexOf(kw, pos + kw.length);
      }
    }
    hits.sort((a, b) => a.start - b.start || b.kw.length - a.kw.length);
    const window = findAdKeywordWindow(hits);
    if (!window) break;
    text = `${text.slice(0, window.start)}${text.slice(window.end)}`.replace(/ {2,}/g, ' ').trim();
  }
  return text;
}

function findAdKeywordWindow(hits) {
  for (let i = 0; i < hits.length; i++) {
    const seen = new Set([hits[i].kw]);
    let start = hits[i].start;
    let end = hits[i].end;
    for (let j = i + 1; j < hits.length; j++) {
      if (hits[j].start - end > 18) break;
      seen.add(hits[j].kw);
      end = Math.max(end, hits[j].end);
      if (seen.size >= 3 && end - start <= 220) return { start, end };
    }
  }
  return null;
}
function removeSeparators(lines, stats) {
  return lines.filter(l => { const t = l.trim(); const hit = /^[=\-—_~＊*·•。\s]{3,}$/.test(t); if (hit) stats.removedSeparators++; return !hit; });
}
async function getOpenCCConverter() {
  if (!converterCache) {
    try {
      const { Converter } = await import('opencc-js');
      converterCache = Object.fromEntries(Object.entries(OPENCC_TARGET).map(([mode, to]) => [mode, Converter({ from: 'cn', to })]));
    } catch (error) {
      console.warn('OpenCC 載入失敗，改用逐字備援', error);
      converterCache = {};
    }
  }
  return makeToTraditional(converterCache[state.mode] || null, state.mode);
}

function toTraditional(s) {
  return activeConverter ? activeConverter(s) : s;
}
function normalizeSpacing(lines) {
  const out = [];
  let blank = 0;
  for (let l of lines) {
    l = l.replace(/^[\s　]+|[\s　]+$/g, '').replace(/[　]{2,}/g, '　');
    if (!l) { blank++; if (blank <= 1) out.push(''); }
    else { blank = 0; out.push(l); }
  }
  return out;
}
function repairBrokenLines(lines, stats) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line || isChapterTitle(line) || isMeta(line)) { out.push(line); continue; }
    while (i + 1 < lines.length) {
      const next = lines[i + 1].trim();
      if (!next || isChapterTitle(next) || isMeta(next)) break;
      const currentEnds = /[。！？!?」”』…]$/.test(line);
      const nextStartsNew = /^[「“『（(]|^(第[零〇一二兩三四五六七八九十百千萬\d]+[章回卷節集部篇])/.test(next);
      if (currentEnds || nextStartsNew) break;
      line += next;
      stats.mergedLines++;
      i++;
    }
    out.push(line);
  }
  return out;
}

function adjustParagraphs(lines, stats) {
  const max = Math.min(800, Math.max(120, Number(state.paragraphMax) || 220));
  const out = [];
  for (const original of lines) {
    const line = original.trim();
    if (!line || isChapterTitle(line) || isMeta(line)) { out.push(line); continue; }
    let parts = [line];
    if (state.opts.splitBracketBlocks) parts = splitBracketBlocks(parts);
    if (state.opts.splitDialogueParagraphs) parts = splitDialogue(parts);
    if (state.opts.splitLongParagraphs) parts = parts.flatMap(p => splitLongParagraph(p, max));
    if (parts.length > 1) stats.splitParagraphs += parts.length - 1;
    for (const p of parts) {
      if (p.length > max) stats.suspiciousParagraphs++;
      out.push(p);
      out.push('');
    }
  }
  return out;
}

const FIELD_COMPOUND = ['私人屬性', '整體屬性', '綜合屬性', '獨家技能', '專有技能', '個人信息', '人物簡介'];
const FIELD_WINDOW = ['類別', '難度', '通關條件', '時限', '補償', '失敗', '獎勵'];
const FIELD_SIMPLE = ['姓名', '屬性', '稱號', '年齡', '性別', '職業'];

function splitBracketBlocks(parts) {
  return parts.flatMap(part => {
    let t = part.replace(/([】］〕〉》])\s*([【［（(〔〈《])/g, '$1\n\n$2');
    t = t.replace(/([）)])\s*([【［〔〈《])/g, '$1\n\n$2');
    // ）→（ 只在前一組內容夠長時才分段，避免把（第三回合）（神話）這類短修飾語切開
    t = t.replace(/([）)])\s*(?=[（(])/g, (mm, p1, off, s) => {
      const upto = s.slice(0, off);
      const open = Math.max(upto.lastIndexOf('（'), upto.lastIndexOf('('));
      return (off - open - 1) <= 8 ? p1 : p1 + '\n\n';
    });
    // 摺疊窗格標記 】+【主場景…】：+ 留在下一區塊開頭，整塊獨立成段
    t = t.replace(/】(?=\+【)/g, '】\n\n');
    // 窗格欄位（場景：類別／難度／通關條件…；人物：姓名／私人屬性／整體屬性／獨家技能…）各自成段
    t = t.replace(new RegExp(`(?<=[^\\s])(?=(?:${[...FIELD_COMPOUND, ...FIELD_WINDOW].join('|')})[：:])`, 'g'), '\n\n');
    t = t.replace(new RegExp(`(?<=[^\\s])(?<!私人)(?<!整體)(?<!綜合)(?=(?:${FIELD_SIMPLE.join('|')})[：:])`, 'g'), '\n\n');
    return t.split(/\n{2,}/).map(x => x.trim()).filter(Boolean).flatMap(chunk => {
      // 段落以一連串【…】系統訊息開頭、後面接敘述時，敘述切成新段
      const m = chunk.match(/^((?:【[^】]*】)+)([\s\S]+)$/);
      const pieces = (m && m[2].trim()) ? [m[1], m[2].trim()] : [chunk];
      return pieces.flatMap(p => {
        if (/^(?:獨家技能|專有技能|Exclusive Skills)\s*[：:]/i.test(p) || (p.match(/Lv\./g) || []).length >= 3) return splitSkillList(p);
        if (/^(?:整體屬性|綜合屬性|整體能力)\s*[：:]/.test(p)) return splitStatList(p);
        return [p];
      });
    });
  });
}

function splitSkillList(chunk) {
  const m = chunk.match(/^(獨家技能|專有技能|Exclusive Skills)\s*[：:]\s*/i);
  const label = m ? m[0].trim() : null;
  const rest = m ? chunk.slice(m[0].length) : chunk;
  if (!label && (chunk.match(/Lv\./g) || []).length < 3) return [chunk];
  const segs = rest.split(/[，,]\s*/);
  const items = [];
  let tail = '';
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i].trim();
    if (!s) continue;
    if (s.includes('Lv.')) {
      const mm = s.match(/^(.*Lv\.\s*\d+)([\s\S]*)$/);
      items.push(mm[1].trim());
      const rem = mm[2].trim();
      if (rem) { tail = rem + (i + 1 < segs.length ? '，' + segs.slice(i + 1).join('，') : ''); break; }
    } else {
      tail = s + (i + 1 < segs.length ? '，' + segs.slice(i + 1).join('，') : '');
      break;
    }
  }
  const out = [];
  if (label) out.push(label);
  out.push(...items);
  if (tail) out.push(tail);
  return out.length > 1 ? out : [chunk];
}

function splitStatList(chunk) {
  const m = chunk.match(/^(整體屬性|綜合屬性|整體能力)\s*[：:]\s*/);
  if (!m) return [chunk];
  const segs = chunk.slice(m[0].length).split(/[，,]\s*/).map(s => s.trim()).filter(Boolean);
  if (segs.length < 2) return [chunk];
  return [m[0].trim(), ...segs];
}

const ENG_FOOTER_MARK = /[A-Za-z][A-Za-z' ]*Chapter\s*[0-9]+/;
const CN_FOOTER_RE = /^[^\s。，、！？：；]{1,20}第[0-9一二三四五六七八九十百千零兩]+章/;

function isFooterTail(tail) {
  if (/[。！？]/.test(tail) || !ENG_FOOTER_MARK.test(tail.slice(0, 60))) return false;
  if (tail.length <= 110) return true;
  return tail.length <= 170 && (tail.match(/Chapter/g) || []).length >= 2;
}

function removeChapterFooters(lines, log) {
  let removed = 0;
  const isRecapLine = (t) => {
    if (!t) return false;
    const m = t.match(ENG_FOOTER_MARK);
    if (m && isFooterTail(t.slice(m.index))) return true;
    return CN_FOOTER_RE.test(t) && !/[。！？]/.test(t) && t.length <= 110;
  };
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    const m = t.match(ENG_FOOTER_MARK);
    if (m && isFooterTail(t.slice(m.index))) {
      const rest = t.slice(0, m.index).trim();
      if (rest) out.push(rest); // 夾在句尾：只切標記，保留內文
      removed++;
      continue;
    }
    if (CN_FOOTER_RE.test(t) && !/[。！？]/.test(t) && t.length <= 110) {
      // 中文重錄行：只有後面緊接章名（或另一行重錄頁尾）時才移除
      let j = i + 1;
      while (j < lines.length && (!lines[j].trim() || isRecapLine(lines[j].trim()))) j++;
      if (j >= lines.length || isChapterTitle(lines[j].trim())) { removed++; continue; }
    }
    out.push(lines[i]);
  }
  if (removed && log) log.push(`已移除章末重複頁尾：${removed} 處`);
  return out;
}

function splitDialogue(parts) {
  const out = [];
  for (const p of parts) {
    const text = p.replace(/」\s*(?=[「“『])/g, '」\n').replace(/([。！？!?」”』])\s*([安蕾雷他她我你][^，。！？!?「“『]{0,8}(?:說|说道|道|問|答|笑|頓了頓))/g, '$1\n$2');
    out.push(...text.split('\n').map(x => x.trim()).filter(Boolean));
  }
  return out;
}

function splitLongParagraph(text, max) {
  if (text.length <= max) return [text];
  const sentences = text.match(/[^。！？!?；;…]+[。！？!?；;…」”』]*|.+$/g) || [text];
  const out = [];
  let buf = '';
  for (const s of sentences) {
    const next = buf + s;
    if (buf && next.length > max) { out.push(buf); buf = s; }
    else buf = next;
  }
  if (buf) out.push(buf);
  return out.flatMap(chunk => {
    if (chunk.length <= max * 1.8) return [chunk];
    const forced = [];
    for (let i = 0; i < chunk.length; i += max) forced.push(chunk.slice(i, i + max));
    return forced;
  });
}

function normalizeBrackets(lines, log) {
  let changed = 0;
  const out = lines.map(line => {
    let t = line;
    // 系統訊息 [ ] → 【 】，但純數字註腳 [1] 保留
    t = t.replace(/\[(?!\d+\])/g, '【').replace(/(?<!\[\d)\]/g, '】');
    // 小括號半形 → 全形
    t = t.replace(/\(/g, '（').replace(/\)/g, '）');
    // 對話引號 “ ” → 「 」
    t = t.replace(/“/g, '「').replace(/”/g, '」');
    // 強調／次引號 ‘ ’ 成對 → 『 』（逐行配對，避免誤傷英文撇號）
    t = t.replace(/‘([^‘’]{1,30})’/g, '『$1』');
    // 括號內側多餘空白清除（「謝謝。 」→「謝謝。」）
    t = t.replace(/([「『【（])\s+/g, '$1').replace(/\s+([」』】）])/g, '$1');
    if (t !== line) changed++;
    return t;
  });
  if (changed && log) log.push(`已正規化括號（對話「」、次引號『』、全形括號、系統訊息【】）：${changed} 行`);
  return out;
}

const EMBED_MARKER_RE = /([^\s。，、！？：；「」『』【】]{1,14})(第[0-9]+章.{0,40}?[\(（](?:[0-9一二三四五六七八九十]+|完成)[\)）])/;

function extractEmbeddedChapterMarkers(lines, log) {
  let found = 0;
  const out = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t || isChapterTitle(t)) { out.push(line); continue; }
    const m = t.match(EMBED_MARKER_RE);
    if (m && (m.index > 0 || m[0].length < t.length)) {
      if (m.index > 0) out.push(t.slice(0, m.index));
      out.push(m[2]); // 去掉書名等短前綴，讓擷取出的章名能被後續流程辨識
      const rest = t.slice(m.index + m[0].length);
      if (rest) out.push(rest);
      found++;
    } else out.push(line);
  }
  if (found && log) log.push(`已擷取夾在內文裡的章名標記：${found} 處`);
  return out;
}

function isChapterTitle(line) {
  const t = line.trim();
  if (!t || t.length > 60) return false;
  if (/^第[0-9]+回合/.test(t)) return false; // 「第999回合…」是內文（輪迴次數），不是章名
  if (/。/.test(t)) return false; // 含句號的是完整句子，不是章名
  return /^(第[零〇一二兩三四五六七八九十百千萬\d]+[章回卷節集部篇].{0,40}|Chapter\s*\d+.{0,40}|\d+[\.、]\s*.{1,40})$/i.test(t)
    || /^[^\s。，、！？：；「」『』【】]{1,14}第[0-9]+章$/.test(t); // 書名等短前綴＋第N章（站方夾帶格式）
}
function isMeta(line) {
  const t = line.trim();
  return !t || /^\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?$/.test(t) || /^作者[：: ]/.test(t) || /^書名[：: ]/.test(t) || /^來源[：: ]/.test(t) || /^更新[：: ]/.test(t) || /^字數[：: ]/.test(t);
}
function cleanChapters(lines, stats) {
  const out = [];
  let lastChapter = '';
  let afterChapter = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (isChapterTitle(line)) {
      const norm = line.replace(/\s+/g, '');
      if (state.opts.dedupeChapterTitles && norm === lastChapter) { stats.removedDupes++; afterChapter = 1; continue; }
      if (out.length && out[out.length - 1] !== '') out.push('');
      out.push(line);
      lastChapter = norm;
      afterChapter = 1;
      continue;
    }
    if (state.opts.removeFrontMatter && afterChapter > 0 && afterChapter < 8 && isMeta(line)) { stats.removedFront++; afterChapter++; continue; }
    out.push(line);
    afterChapter = line ? 0 : afterChapter ? afterChapter + 1 : 0;
  }
  return out;
}
function safeName(ext, title = state.title || 'novel') {
  return `${title.replace(/[\\/:*?"<>|]/g, '_')}.${ext}`;
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1200);
}
function downloadText() {
  const results = state.batchResults.length ? state.batchResults : [{ clean: state.clean, title: state.title || 'novel' }];
  if (!results[0]?.clean) return;
  results.forEach((r, i) => setTimeout(() => {
    downloadBlob(new Blob([r.clean], { type: 'text/plain;charset=utf-8' }), safeName('txt', r.title || r.file?.name?.replace(/\.(txt|md)$/i, '') || `novel-${i+1}`));
  }, i * 350));
}
function downloadEpub() {
  if (!state.clean) return;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(state.title || 'Novel')}</title><style>body{font-family:serif;line-height:1.7}h1{page-break-before:always}p{text-indent:2em;margin:.8em 0}</style></head><body>${state.clean.split('\n').map(l => isChapterTitle(l) ? `<h1>${esc(l)}</h1>` : l ? `<p>${esc(l)}</p>` : '').join('\n')}</body></html>`;
  downloadBlob(new Blob([html], { type: 'application/xhtml+xml;charset=utf-8' }), safeName('html'));
  alert('MVP 先輸出可匯入多數閱讀器的 HTML；正式 EPUB zip 封裝下一版加入。');
}

render();
