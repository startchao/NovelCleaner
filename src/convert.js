// 簡轉繁與拆字修復的純函式。main.js 與 tests/convert.test.mjs 共用，不碰 DOM。

// ── 台灣用詞（安全詞表）──────────────────────────────────────────
// OpenCC 的 s2twp 會把「的士」換成「計程車」，於是「守城的士兵」變「守城計程車兵」。
// 這裡改用 cn→tw（只轉字形），再套一份只收「不會撞到別的詞」的台灣用詞。
// 規則：只收兩字以上、在小說裡幾乎只有一種意思的詞；作用在已轉好的繁體字上。
// 不收：的士、質量、土豆、默認、項目、菜單、地鐵、窩心（都有別的意思），
// 也不收會跨詞誤配的：高清（提高清晰）、博客（賭博客人）、文件夾（把文件夾在腋下）、酸奶（心酸奶奶）。
export const TW_TERMS = [
  ['視頻通話', '視訊通話'],
  ['筆記本電腦', '筆記型電腦'],
  ['互聯網', '網際網路'],
  ['數據庫', '資料庫'],
  ['服務器', '伺服器'],
  ['打印機', '印表機'],
  ['顯示屏', '螢幕'],
  ['方便麵', '泡麵'],
  ['西紅柿', '番茄'],
  ['三文魚', '鮭魚'],
  ['幼兒園', '幼稚園'],
  ['宇航員', '太空人'],
  ['公交車', '公車'],
  ['摩托車', '機車'],
  ['自行車', '腳踏車'],
  ['出租車', '計程車', '(?!輛)'],
  ['軟件', '軟體'],
  ['硬件', '硬體'],
  ['硬盤', '硬碟'],
  ['U盤', '隨身碟'],
  ['網絡', '網路'],
  ['視頻', '影片'],
  ['鼠標', '滑鼠'],
  ['打印', '列印'],
  ['屏幕', '螢幕'],
  ['短信', '簡訊', '', '(?<![封張])'],
  ['信息', '訊息'],
  ['激光', '雷射'],
  ['鏈接', '連結'],
  ['導彈', '飛彈'],
  ['航天', '航太'],
];

const TW_TERM_RULES = TW_TERMS.map(([from, to, after = '', before = '']) => [new RegExp(before + from + after, 'g'), to]);

export function applyTwTerms(s) {
  let out = s;
  for (const [re, to] of TW_TERM_RULES) out = out.replace(re, to);
  return out;
}

// ── OpenCC 載入失敗時才用的逐字備援 ─────────────────────────────
// 只收一對一、不會錯的字。后（皇后）、云（人云亦云）、万（万俟）、发（頭髮）、
// 里（里程）這類一字多義的字不放，否則會把對的字改錯。
export const FALLBACK_CHARS = [
  ['这里','這裡'],['里面','裡面'],['这','這'],['个','個'],['为','為'],['与','與'],['说','說'],['时','時'],['会','會'],['来','來'],['对','對'],['过','過'],['没','沒'],['见','見'],['门','門'],['开','開'],['关','關'],['点','點'],['头','頭'],['长','長'],['东','東'],['风','風'],['国','國'],['体','體'],['语','語'],['书','書'],['号','號'],['杀','殺'],['稳','穩'],['卫','衛'],['护','護'],['镇','鎮'],['鲜','鮮'],['众','眾'],['气','氣'],['给','給'],['从','從'],['当','當'],['则','則'],['还','還'],['无','無'],['将','將'],['师','師'],['义','義'],['变','變'],['处','處'],['经','經'],['线','線'],['网','網'],['页','頁'],['章节','章節'],['标题','標題'],['台湾','台灣']
];
const HK_CHARS = [['裡','裏'],['台','臺']];

// OpenCC 模式：台灣用詞＝台灣字形＋安全詞表；香港＝香港字形；標準＝標準繁體
export const OPENCC_TARGET = { tw: 'tw', hk: 'hk', std: 't' };

export function makeToTraditional(converter, mode = 'tw') {
  return (s) => {
    if (!s) return s;
    let out;
    if (converter) {
      out = converter(s);
    } else {
      out = s;
      for (const [a, b] of FALLBACK_CHARS) out = out.replaceAll(a, b);
    }
    if (mode === 'tw') out = applyTwTerms(out);
    if (mode === 'hk') for (const [a, b] of HK_CHARS) out = out.replaceAll(a, b);
    return out;
  };
}

// ── 拆字修復 ────────────────────────────────────────────────────
// 偏旁開頭的拆字（氵去、亻尔…）正常文章不會出現，可以直接修。
// 兩個都是常用字的組合（谷欠、身寸、女干）很容易撞到正常的詞：
// 「山谷欠缺」「全身寸寸」「女干部」「男女干活」，所以只在前後文像拆字時才修。
// 「口交」不修：它本身就是一個詞，「路口交叉」「出口交货」也會被誤改成「咬」。
export function fixBrokenWords(s) {
  return s
    .replace(/衤\s*果/g, '裸')
    .replace(/氵\s*去/g, '法')
    .replace(/忄\s*青/g, '情')
    .replace(/亻\s*[尔爾]/g, '你')
    .replace(/谷\s*欠(?![缺债債款账賬钱錢薪租费費])/g, '欲')
    .replace(/身\s*寸(?![寸步土心铁鐵缕縷草长長阴陰光])/g, '射')
    .replace(/(?<=[强強通轮輪诱誘鸡雞])女\s*干(?![部活事吗嗎嘛啥])/g, '奸')
    .replace(/女\s*干(?=[夫淫杀殺情污细細计計臣商笑诈詐贼賊妇婦])/g, '奸');
}

// ── 編碼判斷 ────────────────────────────────────────────────────
// TextDecoder('gb18030') 幾乎不會失敗，所以原本 Big5 檔永遠被當成簡體解成亂碼。
// 改成兩種都解，看哪一種出現比較多常用字。
const COMMON_SC = '的了是不一我他你在有人这说个们来到时大上么着那就也要会没还看';
const COMMON_TC = '的了是不一我他你在有人這說個們來到時大上麼著那就也要會沒還看';

function commonScore(text, chars) {
  const sample = text.slice(0, 20000);
  let n = 0;
  for (const ch of sample) if (chars.includes(ch)) n++;
  const bad = (sample.match(/\uFFFD/g) || []).length;
  return n - bad * 5;
}

export function decodeBuffer(buf) {
  const tryDecode = enc => { try { return new TextDecoder(enc, { fatal: false }).decode(buf); } catch { return ''; } };
  const utf8 = tryDecode('utf-8');
  const bad = (utf8.match(/\uFFFD/g) || []).length;
  if (bad === 0) return utf8.replace(/^\uFEFF/, '');
  const candidates = [utf8, tryDecode('gb18030'), tryDecode('big5')].filter(Boolean);
  let best = utf8, bestScore = -Infinity;
  for (const text of candidates) {
    const score = commonScore(text, COMMON_SC + COMMON_TC);
    if (score > bestScore) { best = text; bestScore = score; }
  }
  return best.replace(/^\uFEFF/, '');
}

// ── 自訂詞庫 ──────────────────────────────────────────
// 一行一條：「原文=改成」（也接受 => 、→ 或 Tab 分隔），# 開頭為註解。
// 原文可以寫簡體（轉換前就鎖住，例如「罗峰=羅峰」）或繁體（轉換後再改，例如「皇後=皇后」）。
// 「只=只」這種左右相同的寫法，就是擋掉這個詞的轉換。
const DICT_SEP = /\s*(?:=>|→|=|\t)\s*/;
const PH_BASE = 0xF0000; // 補充私用區，小說內文不會出現

export function parseDict(text) {
  const map = new Map();
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.split(DICT_SEP);
    if (m.length < 2) continue;
    const from = m[0].trim();
    const to = m.slice(1).join('').trim();
    if (!from || [...from].some(ch => ch.codePointAt(0) >= PH_BASE)) continue;
    map.set(from, to);
  }
  return [...map].map(([from, to]) => ({ from, to })).sort((a, b) => b.from.length - a.from.length);
}

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 回傳 { protect, finish, count }：
// protect(s)  在轉換前把詞庫的原文換成佔位符，轉換器碰不到；
// finish(s)   轉換後再找一次原文（給寫繁體的規則），最後把佔位符換成目標寫法。
export function makeDict(entries) {
  const list = (entries || []).slice(0, 4000);
  const ph = list.map((_, i) => String.fromCodePoint(PH_BASE + i));
  const re = list.length ? new RegExp(list.map(e => reEsc(e.from)).join('|'), 'gu') : null;
  const index = new Map(list.map((e, i) => [e.from, i]));
  const phRe = /[\u{F0000}-\u{FFFFD}]/gu;
  const stats = { count: 0 };
  const lock = (s) => (re ? s.replace(re, m => ph[index.get(m)]) : s);
  return {
    size: list.length,
    stats,
    protect: lock,
    finish(s) {
      return lock(s).replace(phRe, ch => {
        const i = ch.codePointAt(0) - PH_BASE;
        if (i >= list.length) return ch;
        stats.count++;
        return list[i].to;
      });
    },
  };
}
