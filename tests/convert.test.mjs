// 執行：npm test（需先 npm ci）。檢查簡轉繁、拆字修復、編碼判斷不會改錯字。
import assert from 'node:assert/strict';
import { Converter } from 'opencc-js';
import { fixBrokenWords, makeToTraditional, decodeBuffer, OPENCC_TARGET, parseDict, makeDict } from '../src/convert.js';

const tw = makeToTraditional(Converter({ from: 'cn', to: OPENCC_TARGET.tw }), 'tw');
const std = makeToTraditional(Converter({ from: 'cn', to: OPENCC_TARGET.std }), 'std');
const fallback = makeToTraditional(null, 'tw');
const pipeline = s => tw(fixBrokenWords(s));

let failed = 0;
function check(name, actual, expected) {
  try { assert.equal(actual, expected); console.log(`✓ ${name}：${actual}`); }
  catch { failed++; console.error(`✗ ${name}：得到「${actual}」，應為「${expected}」`); }
}

// 1. 不能把「的士」當計程車
check('的士族', pipeline('他是这个城市的士族'), '他是這個城市的士族');
check('的士兵', pipeline('守城的士兵'), '守城的士兵');
check('的士气', pipeline('我写的士气'), '我寫的士氣');

// 2. 一字多義的字不能被二次替換
check('皇后太后', pipeline('皇后和太后来了'), '皇后和太后來了');
check('后羿', pipeline('后羿射日'), '后羿射日');
check('人云亦云', pipeline('人云亦云，不知所云'), '人云亦云，不知所云');
check('诗云', pipeline('子曰诗云'), '子曰詩云');
check('万俟', pipeline('万俟卨'), '万俟卨');

// 3. 拆字修復不能撞到正常詞
check('路口交叉', pipeline('路口交叉'), '路口交叉');
check('出口交货', pipeline('出口交货'), '出口交貨');
check('门口交给他', pipeline('门口交给他'), '門口交給他');
check('女干部', pipeline('女干部'), '女幹部');
check('男女干活', pipeline('男女干活'), '男女幹活');
check('山谷欠缺', pipeline('这个山谷欠缺水源'), '這個山谷欠缺水源');
check('全身寸寸', pipeline('全身寸寸断裂'), '全身寸寸斷裂');
check('贴身寸步不离', pipeline('贴身寸步不离'), '貼身寸步不離');

// 4. 拆字修復仍然要修到真的拆字
check('衤果', pipeline('衤果体'), '裸體');
check('谷欠望', pipeline('谷欠望'), '慾望');
check('谷 欠 望（中間有空格）', pipeline('谷 欠 望与氵 去术'), '欲 望與法術');
check('氵去', pipeline('魔氵去'), '魔法');
check('亻尔', pipeline('亻尔好'), '你好');
check('身寸出', pipeline('身寸出一箭'), '射出一箭');
check('强女干', pipeline('强女干'), '強姦');
check('女干臣', pipeline('女干臣当道'), '奸臣當道');

// 5. 台灣用詞（安全詞表）
check('软件网络', pipeline('软件和网络'), '軟體和網路');
check('视频', pipeline('发了一段视频'), '發了一段影片');
check('打印机', pipeline('打印机坏了'), '印表機壞了');
check('鼠标', pipeline('鼠标'), '滑鼠');
check('出租车', pipeline('坐出租车回家'), '坐計程車回家');
check('出租车辆', pipeline('出租车辆'), '出租車輛');
check('一封短信', pipeline('留下一封短信'), '留下一封短信');
check('发短信', pipeline('给她发短信'), '給她發簡訊');
check('提高清晰度', pipeline('提高清晰度'), '提高清晰度');

// 6. 一般轉換照常
check('头发', pipeline('头发'), '頭髮');
check('回家后', pipeline('回家后'), '回家後');
check('里面', pipeline('房间里面'), '房間裡面');
check('台风', pipeline('台风来了'), '颱風來了');
check('一般句子', pipeline('他说这个门开着，我们进去吧。'), '他說這個門開著，我們進去吧。');
check('標準繁體不套台灣詞', std('软件'), '軟件');

// 7. OpenCC 沒載入時的備援也不能改錯
check('備援 皇后', fallback('皇后'), '皇后');
check('備援 这个', fallback('这个'), '這個');

// 8. 編碼判斷：Big5、GB18030、UTF-8
const big5Bytes = Uint8Array.from([0xA7,0xDA,0xBB,0xA1,0xB3,0x6F,0xAD,0xD3,0xAA,0xF9,0xA6,0xB3,0xA4,0x48,0xA6,0x62,0xAE,0x61,0xA1,0x41]); // 我說這個門有人在家，
check('Big5 檔', decodeBuffer(big5Bytes.buffer), '我說這個門有人在家，');
const gbBytes = Uint8Array.from([0xCE,0xD2,0xCB,0xB5,0xD5,0xE2,0xB8,0xF6,0xC3,0xC5,0xD3,0xD0,0xC8,0xCB,0xD4,0xDA,0xBC,0xD2,0xA3,0xAC]); // 我说这个门有人在家，
check('GB18030 檔', decodeBuffer(gbBytes.buffer), '我说这个门有人在家，');
check('Big5 長文', decodeBuffer(Uint8Array.from(Array(200).fill([...big5Bytes]).flat()).buffer).slice(0, 10), '我說這個門有人在家，');
check('UTF-8 檔', decodeBuffer(new TextEncoder().encode('\uFEFF我說這個門').buffer), '我說這個門');

// 9. 自訂詞庫：固定寫法、擋掉轉換、修正轉錯
const withDict = (text, src, conv = s => tw(fixBrokenWords(s))) => { const d = makeDict(parseDict(text)); return d.finish(conv(d.protect(src))); };
const dictText = `# 註解要略過
罗峰=羅峰
皇後=皇后
只=只
视频=視頻
發財 => 发财
  空白也行 → 空白也可以
壞行沒有等號

太后=太后`;
check('詞庫 解析條數', String(parseDict(dictText).length), '7');
check('詞庫 長的先套', parseDict('罗=羅\n罗峰=洛峰').map(e => e.from).join(','), '罗峰,罗');
check('詞庫 人名固定（簡體原文）', withDict(dictText, '罗峰拔出刀'), '羅峰拔出刀');
check('詞庫 擋掉轉換（左右相同）', withDict(dictText, '只有一只猫'), '只有一只貓');
check('詞庫 蓋過台灣用詞表', withDict(dictText, '看视频'), '看視頻');
check('詞庫 修繁體結果（繁體原文）', withDict('裡=裏', '里面'), '裏面');
check('詞庫 改成別的寫法', withDict(dictText, '恭喜發財'), '恭喜发财');
check('詞庫 箭頭分隔', withDict(dictText, '空白也行'), '空白也可以');
check('詞庫 不影響其他字', withDict(dictText, '软件和网络'), '軟體和網路');
check('詞庫 長詞優先', withDict('罗=羅\n罗峰=洛峰', '罗峰和罗'), '洛峰和羅');
check('詞庫 不轉換時也套用', withDict(dictText, '罗峰', s => s), '羅峰');
check('詞庫 空詞庫不變', withDict('', '守城的士兵'), '守城的士兵');
check('詞庫 特殊符號原文', withDict('(笑)=（笑）\nA.I.=AI', '他(笑)说A.I.'), '他（笑）說AI');
{ const d = makeDict(parseDict('罗峰=羅峰')); d.finish(tw(d.protect('罗峰见罗峰'))); check('詞庫 替換計數', String(d.stats.count), '2'); }

if (failed) { console.error(`\n${failed} 項失敗`); process.exit(1); }
console.log('\n全部通過');
