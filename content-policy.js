'use strict';
/**
 * 消息内容违规词审核模块
 *
 * 用于审核用户发送的消息文本（群聊/私聊文字、文件说明、位置说明等）。
 * 命中违规词即判定拦截：调用方应不存储、不广播，并向发送者回执 messageBlocked。
 *
 * 词库：config/message-blacklist.txt，子串匹配（不区分大小写），约 3 秒热加载。
 */

const fs = require('fs');
const path = require('path');

const BLACKLIST_FILE = path.join(__dirname, 'config', 'message-blacklist.txt');

let words = [];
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
    words = readWords(BLACKLIST_FILE);
}

reload(true);

function mtimeOf(file) {
    try {
        return fs.statSync(file).mtimeMs;
    } catch (e) {
        return 0;
    }
}
let prevMtime = mtimeOf(BLACKLIST_FILE);
const hotTimer = setInterval(() => {
    const m = mtimeOf(BLACKLIST_FILE);
    if (m !== prevMtime) {
        prevMtime = m;
        reload(true);
    }
}, 3000);
if (hotTimer.unref) hotTimer.unref();

/**
 * 审核文本是否含违规词。
 * @param {string} text 待审核文本（空/非字符串直接通过）
 * @returns {{ok: boolean, matchedWord?: string, reason?: string}}
 */
function checkText(text) {
    reload();
    if (!text || typeof text !== 'string') {
        return { ok: true };
    }
    const lower = text.toLowerCase();
    for (const w of words) {
        if (w && lower.includes(String(w).toLowerCase())) {
            return { ok: false, matchedWord: w, reason: '消息包含违规词，已被拦截' };
        }
    }
    return { ok: true };
}

module.exports = { checkText, _reload: () => reload(true) };
