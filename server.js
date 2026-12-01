
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const dns = require('dns').promises;
const WebSocket = require('ws');
const Busboy = require('busboy');
const Database = require('better-sqlite3');
const { validateNickname } = require('./nickname-policy');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'chat.db');
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB) || 25;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const HISTORY_PAGE_SIZE = 50;
const MAX_CONTENT_LENGTH = 4000;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

// ========== 上传白名单 ==========
const ALLOWED_EXTENSIONS = new Map([
    ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['png', 'image/png'],
    ['gif', 'image/gif'], ['webp', 'image/webp'], ['bmp', 'image/bmp'],
    ['pdf', 'application/pdf'], ['doc', 'application/msword'],
    ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['xls', 'application/vnd.ms-excel'],
    ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    ['ppt', 'application/vnd.ms-powerpoint'],
    ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    ['txt', 'text/plain'], ['md', 'text/markdown'], ['csv', 'text/csv'],
    ['json', 'application/json'],
    ['zip', 'application/zip'], ['rar', 'application/vnd.rar'],
    ['7z', 'application/x-7z-compressed'], ['tar', 'application/x-tar'],
    ['gz', 'application/gzip'],
    ['webm', 'audio/webm'], ['ogg', 'audio/ogg'], ['mp3', 'audio/mpeg'],
    ['wav', 'audio/wav'], ['m4a', 'audio/mp4'], ['mp4', 'audio/mp4']
]);

const EXT_FROM_MIME = new Map([
    ['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/gif', 'gif'],
    ['image/webp', 'webp'], ['image/bmp', 'bmp'],
    ['application/pdf', 'pdf'], ['text/plain', 'txt'], ['text/markdown', 'md'],
    ['text/csv', 'csv'], ['application/json', 'json'],
    ['application/zip', 'zip'], ['application/x-7z-compressed', '7z'],
    ['audio/webm', 'webm'], ['audio/ogg', 'ogg'], ['audio/mpeg', 'mp3'],
    ['audio/wav', 'wav'], ['audio/mp4', 'm4a']
]);

function kindOf(ext) {
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(ext)) return 'image';
    if (['webm', 'ogg', 'mp3', 'wav', 'm4a', 'mp4'].includes(ext)) return 'audio';
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return 'archive';
    return 'document';
}

// ========== 数据库 ==========
const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS rooms (
    name TEXT PRIMARY KEY,
    password_salt TEXT,
    password_hash TEXT,
    owner TEXT,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL DEFAULT 'room',
    room TEXT NOT NULL,
    username TEXT NOT NULL,
    avatar TEXT DEFAULT '',
    type TEXT NOT NULL DEFAULT 'message',
    content TEXT DEFAULT '',
    image_url TEXT,
    file_url TEXT,
    file_name TEXT,
    file_size INTEGER,
    file_mime TEXT,
    duration REAL,
    waveform TEXT,
    latitude REAL,
    longitude REAL,
    to_user TEXT,
    reply_to TEXT,
    created_at INTEGER NOT NULL,
    edited INTEGER DEFAULT 0,
    recalled INTEGER DEFAULT 0,
    deleted INTEGER DEFAULT 0,
    reactions TEXT DEFAULT '{}',
    reads TEXT DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_messages_room ON messages(scope, room, id);
CREATE INDEX IF NOT EXISTS idx_messages_user ON messages(username, id);
CREATE TABLE IF NOT EXISTS admins (
    username TEXT PRIMARY KEY,
    role TEXT NOT NULL DEFAULT 'admin',
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS mutes (
    username TEXT NOT NULL,
    room TEXT NOT NULL DEFAULT '*',
    until INTEGER,
    PRIMARY KEY (username, room)
);
CREATE TABLE IF NOT EXISTS webhooks (
    token TEXT PRIMARY KEY,
    room TEXT NOT NULL,
    created_by TEXT,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS link_previews (
    url TEXT PRIMARY KEY,
    data TEXT,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS votes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room TEXT NOT NULL,
    title TEXT NOT NULL,
    options TEXT NOT NULL,
    multi INTEGER NOT NULL DEFAULT 0,
    deadline TEXT,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    ended INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_votes_room ON votes(room, id);
CREATE TABLE IF NOT EXISTS vote_ballots (
    vote_id INTEGER NOT NULL,
    username TEXT NOT NULL,
    option_index INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (vote_id, username, option_index)
);
CREATE INDEX IF NOT EXISTS idx_vote_ballots_vote ON vote_ballots(vote_id);
`);

// 兼容旧库：补充投票 ended 字段
try {
    const voteColumns = db.prepare('PRAGMA table_info(votes)').all().map(column => column.name);
    if (!voteColumns.includes('ended')) {
        db.exec('ALTER TABLE votes ADD COLUMN ended INTEGER NOT NULL DEFAULT 0');
    }
} catch (error) {
    console.warn('投票表迁移失败:', error.message);
}

function ensureRoom(name, password = '', owner = '') {
    const exists = db.prepare('SELECT name FROM rooms WHERE name = ?').get(name);
    if (exists) return false;
    let salt = null;
    let hash = null;
    if (password) {
        salt = crypto.randomBytes(16).toString('hex');
        hash = hashPassword(password, salt);
    }
    db.prepare('INSERT INTO rooms (name, password_salt, password_hash, owner, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(name, salt, hash, owner, Date.now());
    return true;
}

ensureRoom('大厅');

function hashPassword(password, salt) {
    return crypto.scryptSync(String(password), salt, 32).toString('hex');
}

function verifyPassword(password, salt, hash) {
    if (!salt || !hash) return true;
    if (typeof password !== 'string' || !password) return false;
    const candidate = Buffer.from(hashPassword(password, salt), 'hex');
    const expected = Buffer.from(hash, 'hex');
    return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

const adminStmt = db.prepare('SELECT username, role FROM admins');
let adminRoles = new Map();
function refreshAdmins() {
    adminRoles = new Map(adminStmt.all().map(row => [row.username, row.role]));
}
refreshAdmins();

// 环境变量中指定的管理员
if (process.env.CHAT_ADMIN_USERS) {
    process.env.CHAT_ADMIN_USERS.split(',').map(s => s.trim()).filter(Boolean).forEach(name => {
        if (!adminRoles.has(name)) {
            db.prepare('INSERT OR IGNORE INTO admins (username, role, created_at) VALUES (?, ?, ?)').run(name, 'admin', Date.now());
        }
    });
    refreshAdmins();
}

function isAdmin(name) {
    return adminRoles.has(name);
}

function roleOf(name) {
    return adminRoles.get(name) || 'user';
}

// ========== 时间与工具 ==========
const dateFormatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: process.env.CHAT_TIMEZONE || 'Asia/Shanghai',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false
});

function formatTime(ts) {
    return dateFormatter.format(new Date(ts));
}

function safeJson(value, fallback) {
    if (value === null || value === undefined || value === '') return fallback;
    try {
        return JSON.parse(value);
    } catch (e) {
        return fallback;
    }
}

function generateAvatar(username) {
    const colors = [
        '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFA07A', '#98D8C8',
        '#F7DC6F', '#BB8FCE', '#85C1E2', '#F8B500', '#00CED1'
    ];
    return colors[(username && username.charCodeAt ? username.charCodeAt(0) : 0) % colors.length];
}

function cleanText(value, max = MAX_CONTENT_LENGTH) {
    if (typeof value !== 'string') return '';
    return value.replace(/\u0000/g, '').slice(0, max);
}

function normalizeRoom(value) {
    if (typeof value !== 'string') return '大厅';
    const name = value.trim();
    if (!name || name.length > 30 || /[\u0000-\u001f]/.test(name)) return '大厅';
    return name;
}

function dmKey(a, b) {
    return 'dm:' + [a, b].sort().join('\u0001');
}

function validUsername(name) {
    return typeof name === 'string' && name.length >= 2 && name.length <= 20 &&
        /^[\u4e00-\u9fa5a-zA-Z0-9_]+$/.test(name);
}

function validUploadUrl(value, allowDataImage = false) {
    if (typeof value !== 'string') return false;
    if (/^\/uploads\/[A-Za-z0-9._-]+$/.test(value)) return true;
    if (allowDataImage && /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return true;
    return false;
}

// ========== 消息持久化 ==========
const insertMessageStmt = db.prepare(`
INSERT INTO messages (
    scope, room, username, avatar, type, content,
    image_url, file_url, file_name, file_size, file_mime,
    duration, waveform, latitude, longitude,
    to_user, reply_to, created_at, reactions, reads
) VALUES (
    @scope, @room, @username, @avatar, @type, @content,
    @image_url, @file_url, @file_name, @file_size, @file_mime,
    @duration, @waveform, @latitude, @longitude,
    @to_user, @reply_to, @created_at, '{}', '{}'
)`);

function insertMessage(fields) {
    const row = {
        scope: fields.scope || 'room',
        room: fields.room,
        username: fields.username,
        avatar: fields.avatar || '',
        type: fields.type || 'message',
        content: fields.content || '',
        image_url: fields.image_url || null,
        file_url: fields.file_url || null,
        file_name: fields.file_name || null,
        file_size: fields.file_size == null ? null : fields.file_size,
        file_mime: fields.file_mime || null,
        duration: fields.duration == null ? null : fields.duration,
        waveform: fields.waveform ? JSON.stringify(fields.waveform) : null,
        latitude: fields.latitude == null ? null : fields.latitude,
        longitude: fields.longitude == null ? null : fields.longitude,
        to_user: fields.to_user || null,
        reply_to: fields.reply_to ? JSON.stringify(fields.reply_to) : null,
        created_at: Date.now()
    };
    const info = insertMessageStmt.run(row);
    return db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid);
}

function rowToMessage(row) {
    const isPrivate = row.scope === 'dm';
    const message = {
        type: row.type,
        id: String(row.id),
        username: row.username,
        avatar: row.avatar || '',
        content: row.content || '',
        timestamp: formatTime(row.created_at),
        createdAt: row.created_at,
        room: isPrivate ? '' : row.room,
        isPrivate: isPrivate,
        reads: safeJson(row.reads, {}),
        reactions: safeJson(row.reactions, {}),
        admin: isAdmin(row.username)
    };
    if (row.image_url) message.imageUrl = row.image_url;
    if (row.file_url) {
        message.fileUrl = row.file_url;
        message.fileName = row.file_name || '文件';
        message.fileSize = row.file_size || 0;
        message.fileMime = row.file_mime || '';
    }
    if (row.duration != null) message.duration = row.duration;
    if (row.waveform) message.waveform = safeJson(row.waveform, []);
    if (row.latitude != null) message.latitude = row.latitude;
    if (row.longitude != null) message.longitude = row.longitude;
    if (row.to_user) message.toUser = row.to_user;
    if (row.reply_to) message.replyTo = safeJson(row.reply_to, null);
    if (row.edited) message.edited = true;
    return message;
}

function queryHistory(scope, room, beforeId, limit = HISTORY_PAGE_SIZE) {
    let rows;
    if (beforeId) {
        rows = db.prepare(`
            SELECT * FROM messages
            WHERE scope = ? AND room = ? AND id < ? AND deleted = 0 AND recalled = 0
            ORDER BY id DESC LIMIT ?
        `).all(scope, room, beforeId, limit);
    } else {
        rows = db.prepare(`
            SELECT * FROM messages
            WHERE scope = ? AND room = ? AND deleted = 0 AND recalled = 0
            ORDER BY id DESC LIMIT ?
        `).all(scope, room, limit);
    }
    rows.reverse();
    const oldest = rows.length ? rows[0].id : null;
    let hasMore = false;
    if (rows.length === limit && oldest != null) {
        hasMore = !!db.prepare(`
            SELECT 1 FROM messages
            WHERE scope = ? AND room = ? AND id < ? AND deleted = 0 AND recalled = 0 LIMIT 1
        `).get(scope, room, oldest);
    }
    return { messages: rows.map(rowToMessage), hasMore };
}

function escapeLike(value) {
    return value.replace(/[\\%_]/g, ch => '\\' + ch);
}

function searchMessages({ scope, room, keyword, user, limit = 50 }) {
    const params = [scope, room];
    let sql = `SELECT * FROM messages WHERE scope = ? AND room = ? AND deleted = 0 AND recalled = 0`;
    if (keyword) {
        sql += ` AND (content LIKE ? ESCAPE '\\' OR file_name LIKE ? ESCAPE '\\')`;
        const like = `%${escapeLike(keyword)}%`;
        params.push(like, like);
    }
    if (user) {
        sql += ` AND username = ?`;
        params.push(user);
    }
    sql += ` ORDER BY id DESC LIMIT ?`;
    params.push(limit);
    const rows = db.prepare(sql).all(...params);
    rows.reverse();
    return rows.map(rowToMessage);
}

function getLockedRooms() {
    return db.prepare('SELECT name FROM rooms WHERE password_hash IS NOT NULL').all().map(r => r.name);
}

function listRooms() {
    return db.prepare('SELECT name FROM rooms ORDER BY created_at ASC').all().map(r => r.name);
}

// ========== 投票 ==========
function getVotePayload(row) {
    const ballots = db.prepare('SELECT username, option_index FROM vote_ballots WHERE vote_id = ? ORDER BY created_at ASC').all(row.id);
    const voteMap = {};
    const voters = {};
    ballots.forEach(ballot => {
        if (!voteMap[ballot.option_index]) voteMap[ballot.option_index] = [];
        if (!voteMap[ballot.option_index].includes(ballot.username)) {
            voteMap[ballot.option_index].push(ballot.username);
        }
        if (!voters[ballot.username]) voters[ballot.username] = [];
        if (!voters[ballot.username].includes(ballot.option_index)) {
            voters[ballot.username].push(ballot.option_index);
        }
    });
    return {
        id: String(row.id),
        title: row.title,
        options: safeJson(row.options, []),
        multiSelect: !!row.multi,
        deadline: row.deadline || null,
        creator: row.created_by,
        createdAt: row.created_at,
        ended: !!row.ended,
        votes: voteMap,
        voters
    };
}

function getRoomVotes(room) {
    return db.prepare('SELECT * FROM votes WHERE room = ? ORDER BY created_at ASC').all(room).map(getVotePayload);
}

function isVoteEnded(vote) {
    if (vote.ended) return true;
    if (!vote.deadline) return false;
    const time = new Date(vote.deadline).getTime();
    return Number.isFinite(time) && time < Date.now();
}

// ========== 禁言 ==========
function getMuteUntil(username, room) {
    const rows = db.prepare('SELECT room, until FROM mutes WHERE username = ? AND (room = ? OR room = ?)')
        .all(username, room, '*');
    if (rows.length === 0) return null;
    if (rows.some(r => r.until == null)) return 0; // 永久
    const max = Math.max(...rows.map(r => r.until || 0));
    return max > Date.now() ? max : null;
}

function sendMuteNotice(ws, until, room) {
    sendTo(ws, {
        type: 'muteState',
        room,
        until,
        message: until === 0 ? '你已被永久禁言' : `你已被禁言，解除时间：${formatTime(until)}`
    });
}

// ========== 昵称检查限流 ==========
const NICKNAME_CHECK_LIMIT = Math.max(1, Number(process.env.NICKNAME_CHECK_LIMIT) || 30);
const NICKNAME_CHECK_WINDOW_MS = Math.max(1000, Number(process.env.NICKNAME_CHECK_WINDOW_MS) || 60000);
const nicknameCheckBuckets = new Map();

function getClientIp(req) {
    if (process.env.CHAT_TRUST_PROXY === '1') {
        const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
        if (forwarded) return forwarded;
    }
    return req.socket.remoteAddress || 'unknown';
}

function consumeNicknameCheckQuota(ip) {
    const now = Date.now();
    const bucket = nicknameCheckBuckets.get(ip);
    if (!bucket || now >= bucket.resetAt) {
        nicknameCheckBuckets.set(ip, { count: 1, resetAt: now + NICKNAME_CHECK_WINDOW_MS });
        return { limited: false, remaining: NICKNAME_CHECK_LIMIT - 1, retryAfter: 0 };
    }
    if (bucket.count >= NICKNAME_CHECK_LIMIT) {
        return {
            limited: true,
            remaining: 0,
            retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
        };
    }
    bucket.count += 1;
    return {
        limited: false,
        remaining: NICKNAME_CHECK_LIMIT - bucket.count,
        retryAfter: 0
    };
}

setInterval(() => {
    const now = Date.now();
    nicknameCheckBuckets.forEach((bucket, ip) => {
        if (now >= bucket.resetAt) nicknameCheckBuckets.delete(ip);
    });
}, 5 * 60 * 1000).unref();

// ========== HTTP 辅助 ==========
function sendJson(res, status, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
    });
    res.end(body);
}

function readBody(req, limit) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on('data', chunk => {
            size += chunk.length;
            if (size > limit) {
                reject(new Error('body_too_large'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', reject);
    });
}

// ========== 上传处理 ==========
function handleUpload(req, res) {
    let responded = false;
    let failure = null;
    let uploaded = null;
    let fileBytes = 0;
    let outStream = null;

    const bb = Busboy({
        headers: req.headers,
        limits: { files: 1, fileSize: MAX_UPLOAD_BYTES, fields: 4 }
    });

    bb.on('file', (name, stream, info) => {
        if (uploaded) {
            stream.resume();
            return;
        }
        const originalName = (info.filename || 'file').slice(0, 200);
        let ext = path.extname(originalName).toLowerCase().replace('.', '');
        if (!ALLOWED_EXTENSIONS.has(ext)) {
            ext = EXT_FROM_MIME.get(String(info.mimeType || '').toLowerCase()) || '';
        }
        if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
            failure = { status: 415, error: `不支持的文件类型，仅允许图片/文档/压缩包/音频` };
            stream.resume();
            return;
        }

        const storedName = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
        const target = path.join(UPLOAD_DIR, storedName);
        fileBytes = 0;
        outStream = fs.createWriteStream(target);
        uploaded = {
            storedName,
            target,
            originalName,
            ext,
            mime: ALLOWED_EXTENSIONS.get(ext),
            kind: kindOf(ext)
        };

        stream.on('data', chunk => { fileBytes += chunk.length; });
        stream.on('limit', () => {
            failure = { status: 413, error: `文件超过 ${MAX_UPLOAD_MB}MB 上限` };
        });
        stream.on('error', () => {
            failure = { status: 500, error: '文件写入失败' };
        });
        stream.pipe(outStream);
    });

    bb.on('error', () => {
        failure = { status: 400, error: '上传解析失败' };
    });

    bb.on('finish', () => {
        if (responded) return;
        responded = true;
        if (outStream) {
            outStream.end(() => {
                if (failure || !uploaded) {
                    try { fs.unlinkSync(uploaded ? uploaded.target : ''); } catch (e) {}
                    return sendJson(res, (failure && failure.status) || 400, { error: (failure && failure.error) || '上传失败' });
                }
                sendJson(res, 200, {
                    url: '/uploads/' + uploaded.storedName,
                    name: uploaded.originalName,
                    size: fileBytes,
                    mime: uploaded.mime,
                    kind: uploaded.kind
                });
            });
        } else {
            sendJson(res, (failure && failure.status) || 400, { error: (failure && failure.error) || '没有收到文件' });
        }
    });

    req.pipe(bb);
}

// ========== 静态资源 ==========
const VENDOR_FILES = new Map([
    ['/vendor/marked.js', { file: 'node_modules/marked/lib/marked.umd.js', mime: 'text/javascript; charset=utf-8' }],
    ['/vendor/purify.js', { file: 'node_modules/dompurify/dist/purify.min.js', mime: 'text/javascript; charset=utf-8' }],
    ['/vendor/highlight.js', { file: 'node_modules/@highlightjs/cdn-assets/highlight.min.js', mime: 'text/javascript; charset=utf-8' }],
    ['/vendor/github-dark.css', { file: 'node_modules/@highlightjs/cdn-assets/styles/github-dark.min.css', mime: 'text/css; charset=utf-8' }]
]);

const STATIC_FILES = new Map([
    ['/', { file: 'index.html', mime: 'text/html; charset=utf-8' }],
    ['/index.html', { file: 'index.html', mime: 'text/html; charset=utf-8' }],
    ['/app.js', { file: 'app.js', mime: 'text/javascript; charset=utf-8' }],
    ['/favicon.ico', { file: 'favicon.ico', mime: 'image/x-icon' }]
]);

function serveFile(res, absolutePath, mime) {
    fs.readFile(absolutePath, (err, content) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('404 Not Found');
            return;
        }
        res.writeHead(200, {
            'Content-Type': mime,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'no-cache'
        });
        res.end(content);
    });
}

function serveVendor(res, entry) {
    const filePath = path.join(ROOT, entry.file);
    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('404 Not Found');
            return;
        }
        res.writeHead(200, {
            'Content-Type': entry.mime,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'public, max-age=86400'
        });
        res.end(content);
    });
}

function serveUpload(req, res, urlPath) {
    const name = path.basename(urlPath);
    if (!/^[A-Za-z0-9._-]+$/.test(name) || name.startsWith('.')) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad request');
        return;
    }
    const filePath = path.join(UPLOAD_DIR, name);
    if (!filePath.startsWith(UPLOAD_DIR + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
    }
    fs.stat(filePath, (err, stat) => {
        if (err || !stat.isFile()) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('File not found');
            return;
        }
        const ext = path.extname(name).toLowerCase().replace('.', '');
        const mime = ALLOWED_EXTENSIONS.get(ext) || 'application/octet-stream';
        const isInline = mime.startsWith('image/') || mime.startsWith('audio/');
        const headers = {
            'Content-Type': mime,
            'X-Content-Type-Options': 'nosniff',
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'public, max-age=31536000, immutable',
            'Content-Disposition': `${isInline ? 'inline' : 'attachment'}; filename="${name}"`
        };

        const range = req.headers.range;
        if (range) {
            const match = /^bytes=(\d*)-(\d*)$/.exec(range);
            if (match) {
                let start = match[1] === '' ? null : Number(match[1]);
                let end = match[2] === '' ? null : Number(match[2]);
                if (start === null && end !== null) {
                    start = Math.max(0, stat.size - end);
                    end = stat.size - 1;
                } else {
                    start = start === null ? 0 : start;
                    end = end === null ? stat.size - 1 : Math.min(end, stat.size - 1);
                }
                if (start <= end && start < stat.size) {
                    res.writeHead(206, {
                        ...headers,
                        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
                        'Content-Length': end - start + 1
                    });
                    fs.createReadStream(filePath, { start, end }).pipe(res);
                    return;
                }
            }
            res.writeHead(416, { ...headers, 'Content-Range': `bytes */${stat.size}` });
            res.end();
            return;
        }

        res.writeHead(200, { ...headers, 'Content-Length': stat.size });
        fs.createReadStream(filePath).pipe(res);
    });
}

// ========== 链接预览（带 SSRF 防护） ==========
function isPrivateAddress(ip) {
    if (net.isIPv4(ip)) {
        const p = ip.split('.').map(Number);
        return p[0] === 0 || p[0] === 10 || p[0] === 127 ||
            (p[0] === 169 && p[1] === 254) ||
            (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
            (p[0] === 192 && p[1] === 168) ||
            (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
            p[0] >= 224;
    }
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') ||
        lower.startsWith('fe8') || lower.startsWith('fe9') ||
        lower.startsWith('fea') || lower.startsWith('feb')) return true;
    if (lower.startsWith('::ffff:')) return isPrivateAddress(lower.slice(7));
    return false;
}

async function assertPublicUrl(target) {
    let u;
    try {
        u = new URL(target);
    } catch (e) {
        throw new Error('invalid_url');
    }
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error('invalid_protocol');
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
        throw new Error('blocked_host');
    }
    if (net.isIP(host)) {
        if (isPrivateAddress(host)) throw new Error('blocked_host');
        return u;
    }
    const addresses = await dns.lookup(host, { all: true });
    if (addresses.length === 0) throw new Error('dns_failed');
    if (addresses.some(a => isPrivateAddress(a.address))) throw new Error('blocked_host');
    return u;
}

function httpGetHtml(targetUrl, redirectsLeft = 3) {
    return new Promise(async (resolve, reject) => {
        let u;
        try {
            u = await assertPublicUrl(targetUrl);
        } catch (e) {
            reject(e);
            return;
        }
        const lib = u.protocol === 'https:' ? https : http;
        const req = lib.get(u, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; ChatLinkPreview/1.0)',
                'Accept': 'text/html,application/xhtml+xml'
            },
            timeout: 6000
        }, res => {
            const status = res.statusCode || 0;
            if ([301, 302, 303, 307, 308].includes(status) && res.headers.location && redirectsLeft > 0) {
                res.resume();
                resolve(httpGetHtml(new URL(res.headers.location, u).href, redirectsLeft - 1));
                return;
            }
            if (status >= 400) {
                res.resume();
                reject(new Error('http_' + status));
                return;
            }
            const contentType = String(res.headers['content-type'] || '');
            if (contentType && !/text\/html|application\/xhtml/i.test(contentType)) {
                res.resume();
                reject(new Error('not_html'));
                return;
            }
            let body = '';
            let bytes = 0;
            res.setEncoding('utf8');
            res.on('data', chunk => {
                bytes += Buffer.byteLength(chunk);
                if (bytes > 512 * 1024) {
                    req.destroy(new Error('too_large'));
                    return;
                }
                body += chunk;
            });
            res.on('end', () => resolve({ finalUrl: u.href, html: body }));
        });
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', reject);
    });
}

function decodeHtml(value) {
    return String(value || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(Number(d)));
}

function parseLinkPreview(html, baseUrl) {
    const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
    const readMeta = (key) => {
        for (const tag of metaTags) {
            const isKey = new RegExp(`(?:property|name)\\s*=\\s*["']${key}["']`, 'i').test(tag);
            if (!isKey) continue;
            const m = tag.match(/content\s*=\s*["']([^"']*)["']/i);
            if (m) return decodeHtml(m[1]);
        }
        return '';
    };
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const result = {
        title: readMeta('og:title') || (titleMatch ? decodeHtml(titleMatch[1]).trim() : ''),
        description: readMeta('og:description') || readMeta('description'),
        image: readMeta('og:image') || readMeta('twitter:image'),
        site: readMeta('og:site_name')
    };
    if (result.image) {
        try {
            result.image = new URL(result.image, baseUrl).href;
        } catch (e) {
            result.image = '';
        }
    }
    result.title = result.title.slice(0, 160);
    result.description = result.description.slice(0, 400);
    return result;
}

function handleLinkPreview(req, res, query) {
    const target = query.get('url');
    if (!target || target.length > 2048) {
        return sendJson(res, 400, { error: '缺少 url 参数' });
    }
    const cached = db.prepare('SELECT data, created_at FROM link_previews WHERE url = ?').get(target);
    if (cached && Date.now() - cached.created_at < 24 * 60 * 60 * 1000) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        res.end(cached.data || '{}');
        return;
    }
    httpGetHtml(target).then(({ finalUrl, html }) => {
        const data = parseLinkPreview(html, finalUrl);
        data.url = finalUrl;
        const body = JSON.stringify(data);
        db.prepare('INSERT INTO link_previews (url, data, created_at) VALUES (?, ?, ?) ON CONFLICT(url) DO UPDATE SET data = excluded.data, created_at = excluded.created_at')
            .run(target, body, Date.now());
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
        res.end(body);
    }).catch(err => {
        sendJson(res, 502, { error: '预览获取失败', detail: String(err.message || err) });
    });
}

// ========== Webhook ==========
function handleWebhook(req, res, token) {
    const hook = db.prepare('SELECT * FROM webhooks WHERE token = ?').get(token);
    if (!hook) {
        return sendJson(res, 404, { error: 'Webhook 不存在' });
    }
    readBody(req, 64 * 1024).then(buffer => {
        const contentType = String(req.headers['content-type'] || '');
        let payload = {};
        const raw = buffer.toString('utf8').trim();
        if (contentType.includes('application/json')) {
            try {
                payload = JSON.parse(raw || '{}');
            } catch (e) {
                return sendJson(res, 400, { error: 'JSON 格式错误' });
            }
        } else if (contentType.includes('application/x-www-form-urlencoded')) {
            const params = new URLSearchParams(raw);
            payload = { content: params.get('content') || params.get('text') || '', username: params.get('username') };
        } else {
            payload = { content: raw };
        }
        const content = cleanText(payload.content || payload.text || '', 2000);
        if (!content) {
            return sendJson(res, 400, { error: 'content 不能为空' });
        }
        const botName = cleanText(payload.username || 'Webhook机器人', 20).trim() || 'Webhook机器人';
        const botCheck = validateNickname(botName);
        if (!botCheck.ok) {
            return sendJson(res, 400, { error: '机器人昵称不合规：' + botCheck.message });
        }
        ensureRoom(hook.room);
        const row = insertMessage({
            scope: 'room',
            room: hook.room,
            username: botName.slice(0, 20),
            avatar: generateAvatar(botName),
            type: 'message',
            content
        });
        broadcastToRoom(hook.room, rowToMessage(row));
        sendJson(res, 200, { ok: true, id: String(row.id), room: hook.room });
    }).catch(() => {
        sendJson(res, 413, { error: '请求体过大' });
    });
}

// ========== HTTP 服务 ==========
const server = http.createServer((req, res) => {
    const parsed = new URL(req.url, 'http://localhost');
    const pathname = parsed.pathname;

    if (req.method === 'POST' && pathname === '/api/upload') {
        return handleUpload(req, res);
    }

    if (req.method === 'GET' && pathname === '/api/link-preview') {
        return handleLinkPreview(req, res, parsed.searchParams);
    }

    const webhookMatch = /^\/api\/webhook\/([a-f0-9]{32})$/.exec(pathname);
    if (req.method === 'POST' && webhookMatch) {
        return handleWebhook(req, res, webhookMatch[1]);
    }

    if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
            ok: true,
            rooms: listRooms(),
            admins: [...adminRoles.keys()],
            messages: db.prepare('SELECT COUNT(*) AS count FROM messages WHERE deleted = 0').get().count
        });
    }

    if (req.method === 'GET' && pathname === '/api/nickname/check') {
        const quota = consumeNicknameCheckQuota(getClientIp(req));
        if (quota.limited) {
            res.writeHead(429, {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store',
                'Retry-After': String(quota.retryAfter),
                'X-RateLimit-Limit': String(NICKNAME_CHECK_LIMIT),
                'X-RateLimit-Remaining': '0'
            });
            res.end(JSON.stringify({
                ok: false,
                error: 'rate_limited',
                message: `昵称检查过于频繁，请 ${quota.retryAfter} 秒后再试`
            }));
            return;
        }
        res.setHeader('X-RateLimit-Limit', String(NICKNAME_CHECK_LIMIT));
        res.setHeader('X-RateLimit-Remaining', String(quota.remaining));
        const result = validateNickname(parsed.searchParams.get('name') || '');
        return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'GET' && pathname === '/api/history') {
        const room = normalizeRoom(parsed.searchParams.get('room') || '大厅');
        if (!db.prepare('SELECT name FROM rooms WHERE name = ?').get(room)) {
            return sendJson(res, 404, { error: '房间不存在' });
        }
        const rawBefore = Number(parsed.searchParams.get('before_id'));
        const limit = Math.min(100, Math.max(1, Number(parsed.searchParams.get('limit')) || HISTORY_PAGE_SIZE));
        const history = queryHistory('room', room, Number.isFinite(rawBefore) && rawBefore > 0 ? rawBefore : null, limit);
        return sendJson(res, 200, {
            room,
            before_id: Number.isFinite(rawBefore) && rawBefore > 0 ? rawBefore : null,
            messages: history.messages,
            hasMore: history.hasMore
        });
    }

    if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
        return serveUpload(req, res, pathname);
    }

    if (req.method === 'GET') {
        if (VENDOR_FILES.has(pathname)) return serveVendor(res, VENDOR_FILES.get(pathname));
        if (STATIC_FILES.has(pathname)) {
            const entry = STATIC_FILES.get(pathname);
            return serveFile(res, path.join(ROOT, entry.file), entry.mime);
        }
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
});

// ========== WebSocket 服务 ==========
const wss = new WebSocket.Server({ server });
const users = new Map();
let pinnedMessages = {};
let announcements = [];
let announcementSeq = 0;

function sendTo(ws, data) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
    }
}

function broadcast(data) {
    wss.clients.forEach(client => sendTo(client, data));
}

function broadcastToRoom(room, data) {
    wss.clients.forEach(client => {
        const user = users.get(client);
        if (user && user.room === room) sendTo(client, data);
    });
}

function broadcastToOthersInRoom(sender, room, data) {
    wss.clients.forEach(client => {
        const user = users.get(client);
        if (user && user.room === room && client !== sender) sendTo(client, data);
    });
}

function broadcastToUser(targetUsername, data) {
    wss.clients.forEach(client => {
        const user = users.get(client);
        if (user && user.username === targetUsername) sendTo(client, data);
    });
}

function getRoomUsers(room) {
    const result = [];
    const seen = new Set();
    users.forEach(user => {
        if (!user || user.room !== room) return;
        const name = typeof user.username === 'string' ? user.username.trim() : '';
        if (!name || seen.has(name)) return;
        seen.add(name);
        result.push({
            username: name,
            avatar: user.avatar || generateAvatar(name),
            admin: isAdmin(name)
        });
    });
    return result;
}

function countUserSockets(name, room) {
    let count = 0;
    users.forEach(user => {
        if (user && user.username === name && user.room === room) count += 1;
    });
    return count;
}

function notifyAdminsChanged() {
    refreshAdmins();
    broadcast({ type: 'adminUsers', adminUsers: [...adminRoles.keys()] });
}

function canAccessRoom(username, room) {
    if (!room) return false;
    const row = db.prepare('SELECT name FROM rooms WHERE name = ?').get(room);
    return !!row;
}

function registerAdmin(name, role = 'admin') {
    db.prepare('INSERT OR IGNORE INTO admins (username, role, created_at) VALUES (?, ?, ?)').run(name, role, Date.now());
    refreshAdmins();
}

function getAnnouncementList() {
    return announcements;
}

function buildLoginPayload(user) {
    const history = queryHistory('room', user.room);
    return {
        type: 'loginSuccess',
        username: user.username,
        avatar: user.avatar,
        room: user.room,
        rooms: listRooms(),
        lockedRooms: getLockedRooms(),
        messages: history.messages,
        hasMore: history.hasMore,
        votes: getRoomVotes(user.room),
        pinnedMessages,
        announcements: getAnnouncementList(),
        adminUsers: [...adminRoles.keys()],
        role: roleOf(user.username),
        isAdmin: isAdmin(user.username),
        muteUntil: getMuteUntil(user.username, user.room)
    };
}

function buildJoinedPayload(user) {
    const history = queryHistory('room', user.room);
    const roomRow = db.prepare('SELECT * FROM rooms WHERE name = ?').get(user.room) || {};
    return {
        type: 'joinedRoom',
        room: user.room,
        locked: !!roomRow.password_hash,
        messages: history.messages,
        hasMore: history.hasMore,
        users: getRoomUsers(user.room),
        votes: getRoomVotes(user.room),
        rooms: listRooms(),
        lockedRooms: getLockedRooms(),
        pinnedMessages,
        announcements: getAnnouncementList()
    };
}

function blockedByMute(ws, username, room) {
    const until = getMuteUntil(username, room);
    if (until === null) return false;
    sendMuteNotice(ws, until, room);
    return true;
}

wss.on('connection', (ws) => {
    let username = '';
    let avatar = '';
    let currentRoom = '大厅';

    ws.on('message', (raw) => {
        let data;
        try {
            data = JSON.parse(raw.toString());
        } catch (e) {
            return;
        }
        if (!data || typeof data !== 'object') return;

        try {
            if (data.type === 'login') {
                const requested = String(data.username || '').trim();
                const nicknameCheck = validateNickname(requested);
                if (!nicknameCheck.ok) {
                    sendTo(ws, { type: 'loginFailed', message: nicknameCheck.message });
                    return;
                }
                if (users.has(ws)) return;

                username = requested;
                avatar = typeof data.avatar === 'string' && validUploadUrl(data.avatar, true)
                    ? data.avatar
                    : generateAvatar(username);

                if (adminRoles.size === 0) {
                    registerAdmin(username, 'owner');
                    notifyAdminsChanged();
                }

                const requestedRoom = normalizeRoom(data.room);
                ensureRoom(requestedRoom);
                const roomRow = db.prepare('SELECT * FROM rooms WHERE name = ?').get(requestedRoom);
                currentRoom = (roomRow && roomRow.password_hash) ? '大厅' : requestedRoom;
                ensureRoom(currentRoom);

                users.set(ws, { username, avatar, room: currentRoom });
                const user = users.get(ws);

                sendTo(ws, buildLoginPayload(user));

                // 同一用户多端/重复连接时，只在首次进入房间时广播加入
                if (countUserSockets(username, currentRoom) === 1) {
                    broadcastToRoom(currentRoom, {
                        type: 'system',
                        message: `${username} 加入了 ${currentRoom}`,
                        users: getRoomUsers(currentRoom)
                    });
                }

            } else if (!username || !users.has(ws)) {
                sendTo(ws, { type: 'error', message: '请先登录' });

            } else if (data.type === 'message') {
                if (blockedByMute(ws, username, currentRoom)) return;
                const content = cleanText(data.content);
                if (!content.trim()) return;
                const row = insertMessage({
                    scope: 'room',
                    room: currentRoom,
                    username,
                    avatar,
                    type: 'message',
                    content,
                    reply_to: data.replyTo
                });
                broadcastToRoom(currentRoom, rowToMessage(row));

            } else if (data.type === 'privateMessage') {
                if (blockedByMute(ws, username, currentRoom)) return;
                const to = String(data.toUser || '').trim();
                if (!to || !validUsername(to)) {
                    return sendTo(ws, { type: 'error', message: '私聊对象无效' });
                }
                const content = cleanText(data.content);
                if (!content.trim()) return;
                const row = insertMessage({
                    scope: 'dm',
                    room: dmKey(username, to),
                    username,
                    avatar,
                    type: 'privateMessage',
                    content,
                    to_user: to,
                    reply_to: data.replyTo
                });
                const payload = rowToMessage(row);
                if (to !== username) broadcastToUser(to, payload);
                sendTo(ws, payload);

            } else if (data.type === 'imageMessage') {
                if (blockedByMute(ws, username, currentRoom)) return;
                if (!validUploadUrl(data.imageUrl)) {
                    return sendTo(ws, { type: 'error', message: '图片地址无效' });
                }
                const to = data.toUser ? String(data.toUser).trim() : '';
                const isPrivate = !!to && validUsername(to);
                const row = insertMessage({
                    scope: isPrivate ? 'dm' : 'room',
                    room: isPrivate ? dmKey(username, to) : currentRoom,
                    username,
                    avatar,
                    type: 'imageMessage',
                    content: cleanText(data.content) || '[图片]',
                    image_url: data.imageUrl,
                    to_user: isPrivate ? to : null,
                    reply_to: data.replyTo
                });
                const payload = rowToMessage(row);
                if (isPrivate) {
                    if (to !== username) broadcastToUser(to, payload);
                    sendTo(ws, payload);
                } else {
                    broadcastToRoom(currentRoom, payload);
                }

            } else if (data.type === 'fileMessage' || data.type === 'privateFileMessage') {
                if (blockedByMute(ws, username, currentRoom)) return;
                if (!validUploadUrl(data.fileUrl)) {
                    return sendTo(ws, { type: 'error', message: '文件地址无效' });
                }
                const to = data.toUser ? String(data.toUser).trim() : '';
                const isPrivate = data.type === 'privateFileMessage' || (!!to && validUsername(to));
                const size = Number(data.fileSize);
                const row = insertMessage({
                    scope: isPrivate ? 'dm' : 'room',
                    room: isPrivate ? dmKey(username, to) : currentRoom,
                    username,
                    avatar,
                    type: isPrivate ? 'privateFileMessage' : 'fileMessage',
                    content: cleanText(data.content) || `[文件] ${cleanText(data.fileName, 200)}`,
                    file_url: data.fileUrl,
                    file_name: cleanText(data.fileName, 200) || '文件',
                    file_size: Number.isFinite(size) ? Math.max(0, Math.floor(size)) : null,
                    file_mime: cleanText(data.fileMime, 100) || null,
                    to_user: isPrivate ? to : null,
                    reply_to: data.replyTo
                });
                const payload = rowToMessage(row);
                if (isPrivate) {
                    if (to !== username) broadcastToUser(to, payload);
                    sendTo(ws, payload);
                } else {
                    broadcastToRoom(currentRoom, payload);
                }

            } else if (data.type === 'voiceMessage') {
                if (blockedByMute(ws, username, currentRoom)) return;
                if (!validUploadUrl(data.audioUrl)) {
                    return sendTo(ws, { type: 'error', message: '语音地址无效' });
                }
                const to = data.toUser ? String(data.toUser).trim() : '';
                const isPrivate = !!to && validUsername(to);
                const duration = Math.min(600, Math.max(0, Number(data.duration) || 0));
                const waveform = Array.isArray(data.waveform)
                    ? data.waveform.slice(0, 80).map(v => Math.min(100, Math.max(0, Math.round(Number(v) || 0))))
                    : [];
                const row = insertMessage({
                    scope: isPrivate ? 'dm' : 'room',
                    room: isPrivate ? dmKey(username, to) : currentRoom,
                    username,
                    avatar,
                    type: 'voiceMessage',
                    content: '[语音]',
                    file_url: data.audioUrl,
                    file_name: 'voice',
                    file_size: Number(data.fileSize) || null,
                    file_mime: 'audio/webm',
                    duration,
                    waveform,
                    to_user: isPrivate ? to : null,
                    reply_to: data.replyTo
                });
                const payload = rowToMessage(row);
                if (isPrivate) {
                    if (to !== username) broadcastToUser(to, payload);
                    sendTo(ws, payload);
                } else {
                    broadcastToRoom(currentRoom, payload);
                }

            } else if (data.type === 'locationMessage') {
                if (blockedByMute(ws, username, currentRoom)) return;
                const latitude = Number(data.latitude);
                const longitude = Number(data.longitude);
                if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
                    return sendTo(ws, { type: 'error', message: '位置信息无效' });
                }
                const to = data.toUser ? String(data.toUser).trim() : '';
                const isPrivate = !!to && validUsername(to);
                const row = insertMessage({
                    scope: isPrivate ? 'dm' : 'room',
                    room: isPrivate ? dmKey(username, to) : currentRoom,
                    username,
                    avatar,
                    type: 'locationMessage',
                    content: cleanText(data.content) || '[位置共享]',
                    latitude,
                    longitude,
                    to_user: isPrivate ? to : null,
                    reply_to: data.replyTo
                });
                const payload = rowToMessage(row);
                if (isPrivate) {
                    if (to !== username) broadcastToUser(to, payload);
                    sendTo(ws, payload);
                } else {
                    broadcastToRoom(currentRoom, payload);
                }

            } else if (data.type === 'recall') {
                const id = Number(data.messageId);
                if (!Number.isFinite(id)) return;
                const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
                if (!row || row.username !== username) {
                    return sendTo(ws, { type: 'error', message: '只能撤回自己的消息' });
                }
                db.prepare('UPDATE messages SET recalled = 1 WHERE id = ?').run(id);
                const event = { type: 'messageRecalled', messageId: String(id), username };
                if (row.scope === 'room') {
                    broadcastToRoom(row.room, event);
                } else {
                    broadcastToUser(row.username, event);
                    broadcastToUser(row.to_user, event);
                    sendTo(ws, event);
                }

            } else if (data.type === 'readMessage') {
                const id = Number(data.messageId);
                if (!Number.isFinite(id)) return;
                const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
                if (!row || row.scope !== 'room' || row.deleted) return;
                if (row.username === username) return;
                const reads = safeJson(row.reads, {});
                if (reads[username]) return;
                reads[username] = true;
                db.prepare('UPDATE messages SET reads = ? WHERE id = ?').run(JSON.stringify(reads), id);
                broadcastToRoom(row.room, { type: 'messageRead', messageId: String(id), reader: username });

            } else if (data.type === 'editMessage') {
                const id = Number(data.messageId);
                if (!Number.isFinite(id)) return;
                const content = cleanText(data.content);
                if (!content.trim()) return;
                const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
                if (!row || row.deleted || row.recalled) {
                    return sendTo(ws, { type: 'error', message: '消息不存在或已删除' });
                }
                if (row.username !== username) {
                    return sendTo(ws, { type: 'error', message: '只能编辑自己的消息' });
                }
                if (row.type !== 'message' && row.type !== 'privateMessage') {
                    return sendTo(ws, { type: 'error', message: '该类型消息不支持编辑' });
                }
                db.prepare('UPDATE messages SET content = ?, edited = 1 WHERE id = ?').run(content, id);
                const event = {
                    type: 'messageEdited',
                    messageId: String(id),
                    content,
                    edited: true
                };
                if (row.scope === 'room') {
                    broadcastToRoom(row.room, event);
                } else {
                    if (row.to_user && row.to_user !== username) broadcastToUser(row.to_user, event);
                    sendTo(ws, event);
                }

            } else if (data.type === 'createVote') {
                const title = cleanText(data.title, 100).trim();
                const options = Array.isArray(data.options)
                    ? data.options.map(option => cleanText(option, 50).trim()).filter(Boolean).slice(0, 10)
                    : [];
                if (!title) {
                    return sendTo(ws, { type: 'error', message: '投票标题不能为空' });
                }
                if (options.length < 2) {
                    return sendTo(ws, { type: 'error', message: '投票至少需要 2 个选项' });
                }
                const deadline = typeof data.deadline === 'string' ? data.deadline.slice(0, 40) : null;
                const info = db.prepare(`
                    INSERT INTO votes (room, title, options, multi, deadline, created_by, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                `).run(currentRoom, title, JSON.stringify(options), data.multiSelect ? 1 : 0, deadline, username, Date.now());
                const row = db.prepare('SELECT * FROM votes WHERE id = ?').get(info.lastInsertRowid);
                broadcastToRoom(currentRoom, { type: 'newVote', vote: getVotePayload(row) });

            } else if (data.type === 'submitVote') {
                const voteId = Number(data.voteId);
                if (!Number.isFinite(voteId)) return;
                const row = db.prepare('SELECT * FROM votes WHERE id = ?').get(voteId);
                if (!row || row.room !== currentRoom) {
                    return sendTo(ws, { type: 'error', message: '投票不存在' });
                }
                const vote = getVotePayload(row);
                if (isVoteEnded(vote)) {
                    return sendTo(ws, { type: 'error', message: '投票已结束' });
                }
                const options = vote.options;
                let selected = Array.isArray(data.options)
                    ? data.options.map(Number).filter(index => Number.isInteger(index) && index >= 0 && index < options.length)
                    : [];
                selected = [...new Set(selected)];
                if (!vote.multiSelect) selected = selected.slice(0, 1);
                if (selected.length === 0) {
                    return sendTo(ws, { type: 'error', message: '请选择至少一个选项' });
                }
                const castBallots = db.transaction(() => {
                    db.prepare('DELETE FROM vote_ballots WHERE vote_id = ? AND username = ?').run(voteId, username);
                    const insert = db.prepare('INSERT OR IGNORE INTO vote_ballots (vote_id, username, option_index, created_at) VALUES (?, ?, ?, ?)');
                    selected.forEach(index => insert.run(voteId, username, index, Date.now()));
                });
                castBallots();
                const updated = db.prepare('SELECT * FROM votes WHERE id = ?').get(voteId);
                broadcastToRoom(currentRoom, { type: 'updateVote', vote: getVotePayload(updated) });

            } else if (data.type === 'endVote') {
                const voteId = Number(data.voteId);
                if (!Number.isFinite(voteId)) return;
                const row = db.prepare('SELECT * FROM votes WHERE id = ?').get(voteId);
                if (!row || row.room !== currentRoom) {
                    return sendTo(ws, { type: 'error', message: '投票不存在' });
                }
                if (row.created_by !== username && !isAdmin(username)) {
                    return sendTo(ws, { type: 'error', message: '只有创建者或管理员可以结束投票' });
                }
                db.prepare('UPDATE votes SET ended = 1 WHERE id = ?').run(voteId);
                const updated = db.prepare('SELECT * FROM votes WHERE id = ?').get(voteId);
                broadcastToRoom(currentRoom, { type: 'updateVote', vote: getVotePayload(updated) });

            } else if (data.type === 'reopenVote') {
                const voteId = Number(data.voteId);
                if (!Number.isFinite(voteId)) return;
                const row = db.prepare('SELECT * FROM votes WHERE id = ?').get(voteId);
                if (!row || row.room !== currentRoom) {
                    return sendTo(ws, { type: 'error', message: '投票不存在' });
                }
                if (row.created_by !== username && !isAdmin(username)) {
                    return sendTo(ws, { type: 'error', message: '只有创建者或管理员可以重新开启投票' });
                }
                if (!isVoteEnded(getVotePayload(row))) {
                    return sendTo(ws, { type: 'error', message: '投票尚未结束，无需重新开启' });
                }
                // 截止时间已过则清空截止时间，否则保留原截止时间
                let deadline = row.deadline;
                const deadlineTime = deadline ? new Date(deadline).getTime() : NaN;
                if (Number.isFinite(deadlineTime) && deadlineTime <= Date.now()) {
                    deadline = null;
                }
                db.prepare('UPDATE votes SET ended = 0, deadline = ? WHERE id = ?').run(deadline, voteId);
                const updated = db.prepare('SELECT * FROM votes WHERE id = ?').get(voteId);
                broadcastToRoom(currentRoom, { type: 'updateVote', vote: getVotePayload(updated) });

            } else if (data.type === 'deleteVote') {
                const voteId = Number(data.voteId);
                if (!Number.isFinite(voteId)) return;
                const row = db.prepare('SELECT * FROM votes WHERE id = ?').get(voteId);
                if (!row || row.room !== currentRoom) {
                    return sendTo(ws, { type: 'error', message: '投票不存在' });
                }
                if (row.created_by !== username && !isAdmin(username)) {
                    return sendTo(ws, { type: 'error', message: '只有创建者或管理员可以删除投票' });
                }
                const removeVote = db.transaction(() => {
                    db.prepare('DELETE FROM vote_ballots WHERE vote_id = ?').run(voteId);
                    db.prepare('DELETE FROM votes WHERE id = ?').run(voteId);
                });
                removeVote();
                broadcastToRoom(currentRoom, {
                    type: 'deleteVote',
                    voteId: String(voteId),
                    room: currentRoom
                });

            } else if (data.type === 'createRoom') {
                const name = String(data.roomName || '').trim().slice(0, 30);
                if (!name || /[\u0000-\u001f]/.test(name)) {
                    return sendTo(ws, { type: 'error', message: '房间名称无效' });
                }
                if (db.prepare('SELECT name FROM rooms WHERE name = ?').get(name)) {
                    return sendTo(ws, { type: 'error', message: '房间已存在' });
                }
                const password = cleanText(data.password, 64);
                ensureRoom(name, password, username);
                broadcast({ type: 'roomCreated', room: name, locked: !!password });

            } else if (data.type === 'joinRoom') {
                const target = normalizeRoom(data.room);
                const roomRow = db.prepare('SELECT * FROM rooms WHERE name = ?').get(target);
                if (!roomRow) {
                    return sendTo(ws, { type: 'joinRoomFailed', room: target, message: '房间不存在' });
                }
                if (roomRow.password_hash &&
                    !verifyPassword(String(data.password || ''), roomRow.password_salt, roomRow.password_hash)) {
                    return sendTo(ws, {
                        type: 'joinRoomFailed',
                        room: target,
                        needsPassword: true,
                        message: '房间口令错误'
                    });
                }
                const oldRoom = currentRoom;
                currentRoom = target;
                users.set(ws, { ...(users.get(ws) || {}), username, avatar, room: currentRoom });

                if (oldRoom !== target && countUserSockets(username, oldRoom) === 0) {
                    broadcastToRoom(oldRoom, {
                        type: 'system',
                        message: `${username} 离开了 ${oldRoom}`,
                        users: getRoomUsers(oldRoom)
                    });
                }
                sendTo(ws, buildJoinedPayload(users.get(ws)));
                if (countUserSockets(username, target) === 1) {
                    broadcastToRoom(target, {
                        type: 'system',
                        message: `${username} 加入了 ${target}`,
                        users: getRoomUsers(target)
                    });
                }

            } else if (data.type === 'typing') {
                broadcastToOthersInRoom(ws, currentRoom, { type: 'typing', username });
            } else if (data.type === 'stopTyping') {
                broadcastToOthersInRoom(ws, currentRoom, { type: 'stopTyping', username });

            } else if (data.type === 'updateProfile') {
                const newUsername = String(data.newUsername || '').trim();
                const newAvatar = typeof data.newAvatar === 'string' ? data.newAvatar : '';
                if (newUsername) {
                    const nicknameCheck = validateNickname(newUsername);
                    if (!nicknameCheck.ok) {
                        return sendTo(ws, { type: 'error', message: nicknameCheck.message });
                    }
                }
                if (newUsername && newUsername !== username &&
                    users.size && [...users.values()].some(u => u.username === newUsername)) {
                    return sendTo(ws, { type: 'error', message: '昵称已被占用' });
                }
                const oldUsername = username;
                if (newUsername) username = newUsername;
                if (newAvatar && validUploadUrl(newAvatar, true)) avatar = newAvatar;

                db.prepare('UPDATE messages SET username = ?, avatar = ? WHERE username = ?').run(username, avatar, oldUsername);
                if (adminRoles.has(oldUsername)) {
                    db.prepare('UPDATE admins SET username = ? WHERE username = ?').run(username, oldUsername);
                    db.prepare('UPDATE mutes SET username = ? WHERE username = ?').run(username, oldUsername);
                    refreshAdmins();
                }
                users.set(ws, { ...(users.get(ws) || {}), username, avatar, room: currentRoom });
                sendTo(ws, { type: 'profileUpdated', username, avatar });
                broadcastToRoom(currentRoom, {
                    type: 'system',
                    message: `${oldUsername} 修改了昵称为 ${username}`,
                    users: getRoomUsers(currentRoom)
                });

            } else if (data.type === 'addReaction') {
                const id = Number(data.messageId);
                const emoji = cleanText(data.emoji, 8);
                if (!Number.isFinite(id) || !emoji) return;
                const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
                if (!row || row.deleted) return;
                const targetRoom = row.scope === 'room' ? row.room : '';
                if (row.scope === 'room' && targetRoom !== currentRoom) return;
                if (row.scope === 'dm' && row.username !== username && row.to_user !== username) return;

                const reactions = safeJson(row.reactions, {});
                if (reactions[username] === emoji) {
                    delete reactions[username];
                } else {
                    reactions[username] = emoji;
                }
                db.prepare('UPDATE messages SET reactions = ? WHERE id = ?').run(JSON.stringify(reactions), id);
                const event = { type: 'reactionAdded', messageId: String(id), reactions };
                if (row.scope === 'room') {
                    broadcastToRoom(row.room, event);
                } else {
                    broadcastToUser(row.username, event);
                    broadcastToUser(row.to_user, event);
                }

            } else if (data.type === 'pinMessage') {
                pinnedMessages[String(data.messageId)] = {
                    content: cleanText(data.content, 200),
                    username: cleanText(data.username, 20)
                };
                broadcastToRoom(currentRoom, {
                    type: 'pinMessage',
                    messageId: String(data.messageId),
                    content: cleanText(data.content, 200),
                    username: cleanText(data.username, 20)
                });

            } else if (data.type === 'unpinMessage') {
                delete pinnedMessages[String(data.messageId)];
                broadcastToRoom(currentRoom, { type: 'unpinMessage', messageId: String(data.messageId) });

            } else if (data.type === 'loadHistory') {
                const beforeId = Number(data.beforeId);
                const history = queryHistory('room', currentRoom, Number.isFinite(beforeId) ? beforeId : null);
                sendTo(ws, {
                    type: 'historyPage',
                    room: currentRoom,
                    scope: 'room',
                    messages: history.messages,
                    hasMore: history.hasMore
                });

            } else if (data.type === 'loadDmHistory') {
                const peer = String(data.peer || '').trim();
                if (!validUsername(peer)) return;
                const beforeId = Number(data.beforeId);
                const history = queryHistory('dm', dmKey(username, peer), Number.isFinite(beforeId) ? beforeId : null, 100);
                sendTo(ws, {
                    type: 'dmHistory',
                    peer,
                    scope: 'dm',
                    messages: history.messages,
                    hasMore: history.hasMore
                });

            } else if (data.type === 'loadAround') {
                const id = Number(data.messageId);
                if (!Number.isFinite(id)) return;
                const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
                if (!row || row.deleted) return;
                if (row.scope === 'room' && row.room !== currentRoom) return;
                if (row.scope === 'dm' && row.username !== username && row.to_user !== username) return;
                const rows = db.prepare(`
                    SELECT * FROM messages
                    WHERE scope = ? AND room = ? AND id BETWEEN ? AND ? AND deleted = 0 AND recalled = 0
                    ORDER BY id ASC
                `).all(row.scope, row.room, row.id - 25, row.id + 25);
                sendTo(ws, {
                    type: 'historyAround',
                    scope: row.scope,
                    peer: row.scope === 'dm' ? (row.username === username ? row.to_user : row.username) : null,
                    targetId: String(id),
                    messages: rows.map(rowToMessage)
                });

            } else if (data.type === 'searchMessages') {
                const keyword = cleanText(data.query, 100).trim();
                const user = cleanText(data.user, 20).trim();
                let scope = 'room';
                let roomKey = currentRoom;
                if (data.scope === 'dm' && data.peer) {
                    scope = 'dm';
                    roomKey = dmKey(username, String(data.peer));
                }
                const results = searchMessages({ scope, room: roomKey, keyword, user });
                sendTo(ws, { type: 'searchResults', scope, query: keyword, messages: results });

            } else if (data.type === 'createAnnouncement') {
                const content = cleanText(data.content, 500);
                if (!content) return;
                const announcement = {
                    id: String(++announcementSeq),
                    content,
                    author: username,
                    time: formatTime(Date.now())
                };
                announcements.push(announcement);
                broadcast({ type: 'newAnnouncement', announcement });

            } else if (data.type === 'updateAnnouncement') {
                const item = announcements.find(a => a.id === String(data.id));
                if (!item) return;
                if (item.author !== username && !isAdmin(username)) {
                    return sendTo(ws, { type: 'error', message: '没有权限编辑该公告' });
                }
                const content = cleanText(data.content, 500);
                if (!content) return;
                item.content = content;
                broadcast({ type: 'updateAnnouncement', announcements });

            } else if (data.type === 'deleteAnnouncement') {
                const item = announcements.find(a => a.id === String(data.id));
                if (!item) return;
                if (item.author !== username && !isAdmin(username)) {
                    return sendTo(ws, { type: 'error', message: '没有权限删除该公告' });
                }
                announcements = announcements.filter(a => a.id !== String(data.id));
                broadcast({ type: 'deleteAnnouncement', announcements });

            } else if (data.type === 'adminAction') {
                if (!isAdmin(username)) {
                    return sendTo(ws, { type: 'error', message: '没有管理员权限' });
                }
                const action = String(data.action || '');
                const role = roleOf(username);

                if (action === 'mute') {
                    const target = String(data.target || '').trim();
                    if (!target || target === username) return;
                    if (isAdmin(target) && role !== 'owner') {
                        return sendTo(ws, { type: 'adminResult', action, ok: false, message: '不能禁言其他管理员' });
                    }
                    const minutes = Math.max(0, Math.min(525600, Number(data.minutes) || 0));
                    const until = minutes > 0 ? Date.now() + minutes * 60000 : null;
                    const room = data.room ? normalizeRoom(data.room) : currentRoom;
                    db.prepare(`
                        INSERT INTO mutes (username, room, until) VALUES (?, ?, ?)
                        ON CONFLICT(username, room) DO UPDATE SET until = excluded.until
                    `).run(target, room, until);
                    broadcastToRoom(room, {
                        type: 'system',
                        message: `${target} 已被管理员${minutes ? `禁言 ${minutes} 分钟` : '永久禁言'}`,
                        users: getRoomUsers(room)
                    });
                    broadcastToUser(target, { type: 'muteState', until: until == null ? 0 : until, room });
                    sendTo(ws, { type: 'adminResult', action, ok: true, target, until });

                } else if (action === 'unmute') {
                    const target = String(data.target || '').trim();
                    if (!target) return;
                    db.prepare('DELETE FROM mutes WHERE username = ?').run(target);
                    broadcastToUser(target, { type: 'muteState', until: null, room: null });
                    broadcastToRoom(currentRoom, {
                        type: 'system',
                        message: `${target} 已被解除禁言`,
                        users: getRoomUsers(currentRoom)
                    });
                    sendTo(ws, { type: 'adminResult', action, ok: true, target });

                } else if (action === 'kick') {
                    const target = String(data.target || '').trim();
                    if (!target || target === username) return;
                    if (isAdmin(target) && role !== 'owner') {
                        return sendTo(ws, { type: 'adminResult', action, ok: false, message: '不能踢出其他管理员' });
                    }
                    let kicked = 0;
                    wss.clients.forEach(client => {
                        const user = users.get(client);
                        if (user && user.username === target) {
                            kicked += 1;
                            sendTo(client, { type: 'kicked', reason: '你已被管理员移出聊天室' });
                            try { client.close(4003, 'kicked'); } catch (e) {}
                        }
                    });
                    broadcastToRoom(currentRoom, {
                        type: 'system',
                        message: `${target} 已被管理员移出聊天室`,
                        users: getRoomUsers(currentRoom)
                    });
                    sendTo(ws, { type: 'adminResult', action, ok: true, target, kicked });

                } else if (action === 'deleteMessage') {
                    const id = Number(data.messageId);
                    if (!Number.isFinite(id)) return;
                    const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id);
                    if (!row) {
                        return sendTo(ws, { type: 'adminResult', action, ok: false, message: '消息不存在' });
                    }
                    db.prepare('UPDATE messages SET deleted = 1 WHERE id = ?').run(id);
                    delete pinnedMessages[String(id)];
                    const event = { type: 'messageDeleted', messageId: String(id) };
                    if (row.scope === 'room') {
                        broadcastToRoom(row.room, event);
                    } else {
                        broadcastToUser(row.username, event);
                        broadcastToUser(row.to_user, event);
                        sendTo(ws, event);
                    }
                    sendTo(ws, { type: 'adminResult', action, ok: true, messageId: String(id) });

                } else if (action === 'createWebhook') {
                    const room = normalizeRoom(data.room || currentRoom);
                    ensureRoom(room);
                    const token = crypto.randomBytes(16).toString('hex');
                    db.prepare('INSERT INTO webhooks (token, room, created_by, created_at) VALUES (?, ?, ?, ?)')
                        .run(token, room, username, Date.now());
                    sendTo(ws, {
                        type: 'webhookCreated',
                        token,
                        room,
                        path: `/api/webhook/${token}`
                    });

                } else if (action === 'listWebhooks') {
                    const hooks = db.prepare('SELECT token, room, created_by, created_at FROM webhooks ORDER BY created_at DESC').all()
                        .map(h => ({ ...h, path: `/api/webhook/${h.token}` }));
                    sendTo(ws, { type: 'webhooks', webhooks: hooks });

                } else if (action === 'revokeWebhook') {
                    const token = String(data.token || '');
                    db.prepare('DELETE FROM webhooks WHERE token = ?').run(token);
                    sendTo(ws, { type: 'adminResult', action, ok: true, token });

                } else {
                    sendTo(ws, { type: 'adminResult', action, ok: false, message: '未知操作' });
                }

            } else if (data.type === 'callOffer') {
                broadcastToUser(String(data.toUser || ''), {
                    type: 'callOffer',
                    from: username,
                    avatar,
                    callType: data.callType,
                    callId: String(Date.now())
                });
            } else if (data.type === 'callAnswer') {
                broadcastToUser(String(data.toUser || ''), {
                    type: 'callAnswer',
                    from: username,
                    callId: data.callId
                });
            } else if (data.type === 'callReject') {
                broadcastToUser(String(data.toUser || ''), {
                    type: 'callReject',
                    from: username,
                    callId: data.callId
                });
            } else if (data.type === 'callEnd') {
                broadcastToUser(String(data.toUser || ''), {
                    type: 'callEnd',
                    from: username
                });
            } else if (data.type === 'webrtcOffer' ||
                       data.type === 'webrtcAnswer' ||
                       data.type === 'webrtcIceCandidate') {
                broadcastToUser(String(data.toUser || ''), { ...data, from: username });
            }
        } catch (e) {
            console.error('处理消息失败:', e);
            sendTo(ws, { type: 'error', message: '服务器处理消息失败' });
        }
    });

    ws.on('close', () => {
        if (username) {
            users.delete(ws);
            // 同一用户还有其他连接时，不重复广播离开
            if (countUserSockets(username, currentRoom) === 0) {
                broadcastToRoom(currentRoom, {
                    type: 'system',
                    message: `${username} 离开了 ${currentRoom}`,
                    users: getRoomUsers(currentRoom)
                });
            }
        }
    });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`服务器运行在 http://0.0.0.0:${PORT}`);
    console.log(`本地访问: http://localhost:${PORT}`);
    console.log(`数据库: ${DB_FILE}`);
    console.log(`上传目录: ${UPLOAD_DIR}（单文件上限 ${MAX_UPLOAD_MB}MB）`);
    console.log(`管理员: ${[...adminRoles.keys()].join(', ') || '首个登录用户自动成为管理员'}`);
});
