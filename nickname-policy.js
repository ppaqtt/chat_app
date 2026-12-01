'use strict';
/**
 * 昵称合规校验模块
 *
 * 规则（按优先级）：
 *   1. 非空
 *   2. 长度 2-20
 *   3. 字符集：中文 / 英文 / 数字 / 下划线
 *   4. 违规词黑名单子串匹配（不区分大小写） → 拦截
 *   5. 白名单命中 → 放行（即使像真实姓名）
 *   6. 疑似真实姓名识别 → 拦截
 *
 * 人名识别：仅当昵称全部为汉字时才判定；
 *   单姓 + 1~2 字名（2~3 字），或复姓 + 1~2 字名（3~4 字）。
 *   含数字 / 字母 / 下划线等非汉字字符则自动放行（如 张伟123、张_伟、Alice张伟）。
 *
 * 词库热加载：检测 config/*.txt 的 mtime 变化，约 3 秒生效。
 */

const fs = require('fs');
const path = require('path');

const CONFIG_DIR = path.join(__dirname, 'config');
const BLACKLIST_FILE = path.join(CONFIG_DIR, 'nickname-blacklist.txt');
const ALLOWLIST_FILE = path.join(CONFIG_DIR, 'nickname-allowlist.txt');

const NICKNAME_MIN = 2;
const NICKNAME_MAX = 20;
const NICKNAME_RE = /^[\u4e00-\u9fa5a-zA-Z0-9_]+$/;

// 常见单姓（百家姓）
const SINGLE_SURNAMES = (
  '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜戚谢邹喻柏水窦章' +
  '云苏潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳酆鲍史唐费廉岑薛雷贺倪汤滕殷罗毕郝邬安常' +
  '乐于时傅皮卞齐康伍余元卜顾孟平黄和穆萧尹姚邵湛汪祁毛禹狄米贝明臧计伏成戴谈宋茅庞' +
  '熊纪舒屈项祝董梁杜阮蓝闵席季麻强贾路娄危江童颜郭梅盛林刁钟徐邱骆高夏蔡田樊胡凌霍' +
  '虞万支柯昝管卢莫经房裘缪干解应宗丁宣贲邓郁单杭洪包诸左石崔吉钮龚程嵇邢滑裴陆荣翁' +
  '荀羊於惠甄曲家封芮羿储靳汲邴糜松井段富巫乌焦巴弓牧隗山谷车侯宓蓬全郗班仰秋仲伊宫' +
  '宁仇栾暴甘钭厉戎祖武符刘景詹束龙叶幸司韶郜黎蓟薄印宿白怀蒲邰从鄂索咸籍赖卓蔺屠蒙' +
  '池乔阴鬱胥能苍双闻莘党翟谭贡劳逄姬申扶堵冉宰郦雍卻璩桑桂濮牛寿通边扈燕冀郏浦尚农' +
  '温别庄晏柴瞿阎充慕连茹习宦艾鱼容向古易慎戈廖庾终暨居衡步都耿满弘匡国文寇广禄阙东' +
  '欧殳沃利蔚越夔隆师巩厍聂晁勾敖融冷訾辛阚那简饶空曾毋沙乜养鞠须丰巢关蒯相查后荆红' +
  '游竺权逯盖益桓公'
).split('');

// 常见复姓
const COMPOUND_SURNAMES = [
  '欧阳', '太史', '端木', '上官', '司马', '东方', '独孤', '南宫', '万俟', '闻人',
  '夏侯', '诸葛', '尉迟', '公羊', '赫连', '澹台', '皇甫', '宗政', '濮阳', '公冶',
  '太叔', '申屠', '公孙', '慕容', '仲孙', '钟离', '长孙', '宇文', '司徒', '鲜于',
  '司空', '闾丘', '子车', '亓官', '司寇', '巫马', '公西', '颛孙', '壤驷', '公良',
  '漆雕', '乐正', '宰父', '谷梁', '拓跋', '夹谷', '轩辕', '令狐', '段干', '百里',
  '呼延', '东郭', '南门', '羊舌', '微生', '梁丘', '左丘', '西门', '第五', '即墨'
];

let blacklist = [];
let allowlist = [];
let lastLoad = 0;

function readWords(file) {
  try {
    const txt = fs.readFileSync(file, 'utf8');
    return txt
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
  } catch (e) {
    return [];
  }
}

function reload(force) {
  const now = Date.now();
  if (!force && now - lastLoad < 3000) return;
  lastLoad = now;
  blacklist = readWords(BLACKLIST_FILE);
  allowlist = readWords(ALLOWLIST_FILE);
}

// 启动时加载一次
reload(true);

// 热加载：轮询 mtime，约 3 秒生效；文件不存在时返回 0，新建/删除也能触发
function mtimeOf(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch (e) {
    return 0;
  }
}
const prevMtimes = {
  [BLACKLIST_FILE]: mtimeOf(BLACKLIST_FILE),
  [ALLOWLIST_FILE]: mtimeOf(ALLOWLIST_FILE)
};
const hotTimer = setInterval(() => {
  const bm = mtimeOf(BLACKLIST_FILE);
  const am = mtimeOf(ALLOWLIST_FILE);
  if (bm !== prevMtimes[BLACKLIST_FILE] || am !== prevMtimes[ALLOWLIST_FILE]) {
    prevMtimes[BLACKLIST_FILE] = bm;
    prevMtimes[ALLOWLIST_FILE] = am;
    reload(true);
  }
}, 3000);
if (hotTimer.unref) hotTimer.unref();

function isPureChinese(s) {
  return /^[\u4e00-\u9fa5]+$/.test(s);
}

function looksLikeRealName(nickname) {
  if (!isPureChinese(nickname)) return false; // 含非汉字 → 放行
  const len = nickname.length;
  if (len < 2 || len > 4) return false;
  const firstTwo = nickname.slice(0, 2);
  if (COMPOUND_SURNAMES.includes(firstTwo)) {
    return len === 3 || len === 4; // 复姓 + 1~2 字名
  }
  if (SINGLE_SURNAMES.includes(nickname[0])) {
    return len === 2 || len === 3; // 单姓 + 1~2 字名
  }
  return false;
}

function validateNickname(nickname) {
  reload();
  if (nickname === undefined || nickname === null) {
    return { ok: false, code: 'empty', reason: '昵称不能为空' };
  }
  const n = String(nickname).trim();
  if (!n) {
    return { ok: false, code: 'empty', reason: '昵称不能为空' };
  }
  if (n.length < NICKNAME_MIN || n.length > NICKNAME_MAX) {
    return { ok: false, code: 'length', reason: `昵称长度必须在 ${NICKNAME_MIN}-${NICKNAME_MAX} 个字符之间` };
  }
  if (!NICKNAME_RE.test(n)) {
    return { ok: false, code: 'charset', reason: '昵称只能包含中文、英文、数字和下划线' };
  }
  const lower = n.toLowerCase();
  for (const w of blacklist) {
    if (w && lower.includes(String(w).toLowerCase())) {
      return { ok: false, code: 'blacklist', reason: '昵称包含违规词，请更换' };
    }
  }
  if (allowlist.includes(n)) {
    return { ok: true };
  }
  if (looksLikeRealName(n)) {
    return {
      ok: false,
      code: 'realname',
      reason: '昵称疑似真实姓名，为保护隐私请更换（可加入数字、字母或下划线绕过）'
    };
  }
  return { ok: true };
}

module.exports = {
  validateNickname,
  looksLikeRealName,
  _reload: () => reload(true)
};
