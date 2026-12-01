const fs = require('fs');
const path = require('path');

const CONFIG_DIR = path.join(__dirname, 'config');
const BLACKLIST_FILE = path.join(CONFIG_DIR, 'nickname-blacklist.txt');
const ALLOWLIST_FILE = path.join(CONFIG_DIR, 'nickname-allowlist.txt');

// 内置兜底词库：配置文件缺失时使用
const FALLBACK_BLACKLIST = [
    '色情', '情色', '黄片', '裸聊', '约炮', '一夜情', '卖淫', '嫖娼',
    '赌博', '博彩', '赌场', '六合彩', '毒品', '吸毒', '贩毒',
    '诈骗', '传销', '洗钱', '枪支', '弹药', '炸药', '恐怖', '暴力', '血腥',
    '自杀', '自残', '代孕', '拐卖', '邪教', '反动', '暴乱',
    '傻逼', '煞笔', '沙比', '操你', '草泥马', '妈卖批', '贱人', '婊子',
    '混蛋', '王八蛋', '智障', '脑残', '废物', '滚蛋', '去死', '杂种', '狗娘养',
    '愚蠢', '白痴', '笨蛋', '蠢货', '垃圾', '畜生', '禽兽', '屌丝', '狗东西'
];

const FALLBACK_ALLOWLIST = [
    '杨梅', '丁香', '高兴', '平安', '文明', '花生', '高德', '国美', '京东', '吉利',
    '万达', '白云', '乌云', '彩云', '祥云', '紫云', '黄河', '长江', '江山', '林海',
    '花海', '高山', '黄金', '高原', '王国', '周末', '马路', '马上', '石头', '小米',
    '华为', '美团', '淘宝', '抖音', '微信', '王者', '王子', '文章', '王朝', '荣耀',
    '中兴', '高露洁', '张裕', '杨树', '江苏', '广东', '吉林', '雷达', '文艺', '高铁',
    '安全', '安静', '温和', '和平', '金刚', '江东', '东方红', '文化', '化学',
    '桂林', '武林', '林林', '元宝'
];

// 常见单字姓氏（截取常见部分，避免把普通词误判为人名）
const SURNAMES = new Set(
    '王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董潘袁蔡蒋余于杜叶程魏苏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤常温康施文牛樊葛邢安齐易乔伍庞颜倪庄聂章鲁岳翟殷詹申欧耿关兰焦俞左柳甘祝包宁尚符舒阮柯纪梅童凌毕单季裴霍涂成苗谷盛曲翁冉骆蓝路游辛靳管柴蒙鲍华喻祁蒲房滕屈饶解牟艾尤阳时穆农司卓古吉缪简车项连芦麦褚娄窦戚岑景党宫费卜冷晏席卫米柏宗瞿桂全佟应臧闵苟邬边卞姬师和仇栾隋商刁沙荣巫寇桑郎甄丛仲虞敖巩佘池查麻苑迟邝官封谈匡鞠惠荆乐冀郁胥班储原栗燕楚鄢劳谌奚皮粟冼蔺楼闻厉伊区郜海阚花权强帅屠豆朴盖练廉禹井祖漆巴丰支卿狄平计索宣晋相初门云容敬来扈晁芮普阙浦戈伏鹿薄邸雍辜羊乌母裘亓修邰赫杭况那宿鲜印逯隆茹诸战慕危玉银亢嵇公'
);

const COMPOUND_SURNAMES = new Set([
    '欧阳', '上官', '司马', '诸葛', '东方', '皇甫', '尉迟', '公孙', '慕容',
    '司徒', '司空', '夏侯', '令狐', '独孤', '南宫', '西门', '百里', '呼延',
    '端木', '长孙', '宇文', '轩辕', '东郭', '南门', '闻人', '第五'
]);

// 常见名字用字（用于判断“姓氏 + 1~2 个名字用字”）
const GIVEN_CHARS = new Set(
    '伟芳娜敏静丽强磊军洋勇艳杰娟涛明超秀霞平刚桂英华玉兰凤云鹏辉婷雪琳晨宇浩鑫怡欣悦涵轩然博文武飞慧巧美玲珍荣生龙春红梅蓉莉燕琴芬彩菊洁琼婉娴婧妍妮媛嫣璐瑶琪琦璇珂玥珊莹颖蕾薇蕊芸茜萌菲萱彤晴晶曼诗梦雨露霜冰清湘溪汐澜峰岩松柏竹荷莲香贵福寿喜顺安康健泰和宁远志宏毅坚恒诚信义礼智睿哲思聪捷新亮光耀辰阳曦旭昕晗昭昊钧泽均翔航帆舟驰骋骏斌彬彪成达德东栋发锋歌根广豪鸿虎焕晖基吉嘉建锦进京景敬俊凯楷坤来力立良霖伦茂猛蒙民鸣铭楠祺奇启钦勤庆全群仁锐瑞森善尚少绍胜盛世仕守书帅顺硕腾庭威卫希熙贤晓孝兴雄学勋雅亚炎尧业烨一伊仪宜义鹰映友有羽元源岳允运增展桢振震镇正中忠钟洲柱壮卓宗祖林宝化非作'
);

const PLACEHOLDER_NAMES = new Set([
    '张三', '李四', '王五', '赵六', '钱七', '孙八', '周九', '吴十',
    '张三丰', '李四光', '王小明', '李小明', '张伟', '王伟', '李伟', '刘伟'
]);

let blacklist = [];
let allowlist = new Set();
let lastLoaded = 0;

function readLines(file, fallback) {
    try {
        return fs.readFileSync(file, 'utf8')
            .split(/\r?\n/)
            .map(line => line.trim())
            .filter(line => line && !line.startsWith('#'));
    } catch (e) {
        return fallback.slice();
    }
}

function refreshCache(force) {
    if (!force && Date.now() - lastLoaded < 3000) return;
    lastLoaded = Date.now();
    const words = readLines(BLACKLIST_FILE, FALLBACK_BLACKLIST)
        .map(word => word.toLowerCase())
        .filter(word => word.length >= 2);
    blacklist = [...new Set(words)];
    allowlist = new Set(
        readLines(ALLOWLIST_FILE, FALLBACK_ALLOWLIST).map(name => name.toLowerCase())
    );
}

refreshCache(true);

function looksLikePersonName(name) {
    if (allowlist.has(name.toLowerCase())) return false;
    if (PLACEHOLDER_NAMES.has(name)) return true;
    if (!/^[\u4e00-\u9fa5]+$/.test(name)) return false;

    // 复姓：3~4 字
    if (name.length >= 3 && name.length <= 4) {
        const compound = name.slice(0, 2);
        if (COMPOUND_SURNAMES.has(compound)) {
            const given = name.slice(2);
            if (given.length >= 1 && given.length <= 2 &&
                [...given].every(ch => GIVEN_CHARS.has(ch) || ch === '小')) {
                return true;
            }
        }
    }

    if (name.length < 2 || name.length > 3) return false;
    if (!SURNAMES.has(name[0])) return false;

    const given = name.slice(1);
    if (given.length === 1) {
        return GIVEN_CHARS.has(given);
    }
    // 三字名允许“小”作为名字用字，例如“王小明”
    return [...given].every(ch => GIVEN_CHARS.has(ch) || ch === '小');
}

function validateNickname(raw) {
    refreshCache(false);
    const name = typeof raw === 'string' ? raw.trim() : '';

    if (!name) {
        return { ok: false, message: '昵称不能为空' };
    }
    if (name.length < 2 || name.length > 20) {
        return { ok: false, message: '昵称长度必须在 2-20 个字符之间' };
    }
    if (!/^[\u4e00-\u9fa5a-zA-Z0-9_]+$/.test(name)) {
        return { ok: false, message: '昵称只能包含中文、英文、数字和下划线' };
    }

    // 去掉下划线和数字后再匹配，防止“赌_博”这类绕过
    const compact = name.replace(/[_\d\s]/g, '').toLowerCase();
    for (const word of blacklist) {
        if (compact.includes(word)) {
            return { ok: false, message: '昵称包含违规词，请更换' };
        }
    }

    // 再提取纯中文字符判断人名，防止“张_伟”“张伟123”这类绕过
    const nameCandidate = name.replace(/[^\u4e00-\u9fa5]/g, '');
    if (looksLikePersonName(nameCandidate)) {
        return { ok: false, message: '昵称疑似真实姓名，请使用昵称' };
    }

    return { ok: true, message: '' };
}

module.exports = { validateNickname };
