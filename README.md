# 极简聊天室

一个基于 WebSocket 的实时聊天应用，支持多人在线聊天、表情包、输入状态提示、消息历史保存等功能。

## 🎯 功能特性

### 核心功能
- ✅ 实时消息发送和接收
- ✅ 多人在线聊天
- ✅ 在线用户列表显示
- ✅ 用户加入/离开系统通知

### 第一批功能
- 😊 **表情包支持** - 64 个常用表情，点击即可插入
- ✍️ **输入状态提示** - 显示"xxx正在输入..."
- 💾 **消息历史保存** - 自动保存最近 100 条消息
- ⏰ **完整时间戳** - 显示日期和时间
- 🌙 **黑暗模式切换** - 支持明亮/深色主题，自动保存偏好
- 💬 **消息回复功能** - 点击回复按钮，引用历史消息
- 📣 **@提及功能** - 输入@时显示用户选择，高亮提及
- 🔍 **聊天记录搜索** - 搜索历史消息，点击定位

### 第二批功能
- 🔄 **消息撤回** - 鼠标悬停显示撤回按钮，点击撤回消息
- 🖼️ **用户头像** - 根据昵称自动生成彩色头像，支持自定义上传
- 👥 **私聊功能** - 支持一对一私密聊天，区分群聊和私聊
- ⚙️ **用户资料设置** - 修改昵称、上传自定义头像
- 👍❤️😂 **消息反应功能** - 为消息添加表情反应
- 📎 **文件传输功能** - 上传任意文件，发送并下载

### 第三批功能
- 📷 **图片发送** - 支持发送图片，点击可放大查看
- 🏠 **多房间切换** - 支持创建和切换多个聊天室
- ✅ **消息已读状态** - 显示消息已读人数，点击查看详细列表
- 🌐 **消息翻译** - 支持中英互译，点击翻译按钮切换
- 📌 **消息置顶** - 重要消息置顶显示，顶部消息栏快速跳转
- 📞 **视频/语音通话** - 发起语音/视频通话，来电弹窗接听
- 📍 **位置共享** - 发送当前位置，地图预览，点击打开高德地图

### 第四批功能
- 🔄 **消息编辑** - 允许修改已发送消息，显示(已编辑)标记
- 📤 **消息转发** - 转发消息到其他房间或私聊用户
- ⭐ **消息收藏/星标** - 收藏重要消息，随时在收藏面板查看
- ⚡ **快捷回复** - 保存常用短语，一键发送
- 👥 **@全体成员** - 快速提醒所有人注意
- 🔔 **浏览器通知** - 新消息或来电时的桌面通知
- 🔍 **高级搜索** - 按用户、星标状态等筛选聊天记录
- 💾 **消息导出** - 导出聊天记录为 JSON 文件
- 🎨 **自定义背景** - 预设渐变背景 + 自定义图片
- 🚫 **黑名单功能** - 拉黑用户，隐藏其消息

### 第五批功能（高级扩展）
- 📹 **视频通话（已修复）** - 真正调用摄像头，WebRTC 视频流传输，修复音频播放问题
- 🎤 **语音通话（已修复）** - 真正调用麦克风，WebRTC 音频流传输，修复麦克风权限问题
- 🔍 **麦克风测试** - 通话前测试麦克风是否正常工作
- 📝 **昵称验证** - 登录时检查昵称长度、格式和重复情况
- 📊 **消息统计** - 显示总消息数、今日统计、在线时长等
- ⏰ **定时提醒** - 设置提醒时间，到期弹出通知
- 🔔 **消息提醒声音** - 4种提示音可选，自定义开启/关闭
- ⌨️ **快捷键支持** - Ctrl+Enter发送、Esc关闭、↑↓切换等
- 📢 **群公告** - 管理员发布公告，实时同步给所有成员
- 🗳️ **投票功能** - 创建单选/多选投票，实时显示结果
- 👤 **用户资料卡** - 点击用户名查看详情，快速私聊/拉黑
- 🏷️ **消息标签** - 为消息添加重要/待办/问题/想法标签
- 🛡️ **消息防骚扰** - 关键词过滤、敏感词屏蔽、消息举报
- 📱 **多设备同步** - 设备管理、跨设备同步偏好设置
- 🔐 **私聊加密** - AES加密保护私聊消息安全
- 🤖 **AI助手** - 5种角色模式，智能回复，上下文保持
- 🎯 **智能推荐** - 分析用户习惯，推荐回复内容
- 🎨 **气泡样式** - 6种预设样式，自定义颜色和圆角
- ✨ **消息动画** - 滑入动画、成功动画、撤回动画效果
- 🖼️ **消息预览** - 图片大图预览、文件信息预览
- 🌈 **彩色用户名** - 随机颜色分配，VIP特殊标识
- 💾 **聊天记录备份** - 导出为HTML/JSON/文本，定期自动备份

## 🛠️ 技术栈

- **前端**: HTML5 + CSS3 + JavaScript
- **后端**: Node.js
- **实时通信**: WebSocket (ws 库)
- **音视频通信**: WebRTC API
- **数据存储**: localStorage (客户端)
- **加密**: CryptoJS AES

## 🚀 快速开始

### 环境要求
- Node.js (v14+)
- npm 或 yarn
- 现代浏览器（支持 WebSocket、WebRTC）

### 安装步骤

1. **克隆项目**
   ```bash
   git clone <项目地址>
   cd chat_app
   ```

2. **安装依赖**
   ```bash
   npm install
   ```

3. **启动服务器**
   ```bash
   npm start
   ```

4. **访问应用（本地访问）**
   打开浏览器访问 http://localhost:3000

5. **其他设备访问（局域网访问）**

   要让同一局域网内的其他设备访问，需要：

   - **方法一：使用本机 IP 地址（推荐）**
     1. 查看本机 IP 地址：
        - **快速获取**: 在项目根目录运行 `npm run ip` 或 `npm run get-ip`
        - 手动获取:
          - Windows: 在命令提示符中输入 `ipconfig`，找到 IPv4 地址（如：192.168.x.x）
          - macOS/Linux: 在终端输入 `ifconfig` 或 `ip addr`，找到 inet 地址
     2. （已默认配置）[server.js](file:///workspace/server.js#L573) 已默认监听所有网络接口（0.0.0.0）
     3. 启动服务器：`npm start`
     4. 其他设备可通过 `http://[你的IP地址]:3000` 访问

   - **方法二：使用 Cloudflare Tunnel（推荐，免费！）**
     Cloudflare Tunnel 是最推荐的公网访问方案，完全免费、安全稳定，自带 HTTPS 和 CDN：

     **准备工作**：
     1. 注册 Cloudflare 账号：https://dash.cloudflare.com/sign-up
     2. 添加并配置你的域名到 Cloudflare（修改域名 DNS 为 Cloudflare 提供的 NS）

     **快速开始（开发测试）**：
     ```bash
     # 1. 安装 cloudflared（Windows 用 winget，Linux 用 apt，macOS 用 brew）
     winget install cloudflare.cloudflared  # Windows
     # Linux: curl -L --output cloudflared.deb https://github.com/cloudflare/cloudflare/releases/latest/download/cloudflared-linux-amd64.deb && sudo dpkg -i cloudflared.deb
     # macOS: brew install cloudflared

     # 2. 使用快速隧道（不需要域名，生成临时公网地址）
     cloudflared tunnel --url http://localhost:3000
     # 运行后会生成类似 https://example-trying-pacific.trycloudflare.com 的地址
     ```

     **正式使用（自定义域名）**：
     ```bash
     # 1. 登录 Cloudflare 并授权
     cloudflared tunnel login

     # 2. 创建隧道
     cloudflared tunnel create my-chat-app

     # 3. 绑定域名
     cloudflared tunnel route dns my-chat-app chat.yourdomain.com

     # 4. 创建配置文件 config.yml
     tunnel: 你的Tunnel-ID
     credentials-file: /path/to/你的Tunnel-ID.json
     ingress:
       - hostname: chat.yourdomain.com
         service: http://localhost:3000
       - service: http_status:404

     # 5. 运行隧道
     cloudflared tunnel run my-chat-app
     ```

     **后台服务化**：
     ```bash
     # Linux
     sudo cloudflared service install
     sudo systemctl enable cloudflared
     sudo systemctl start cloudflared

     # Windows
     cloudflared service install
     ```

   - **方法三：其他内网穿透工具**
     如需从外网访问，还可以使用：
     - **ngrok**: `ngrok http 3000`
     - **frp**: 自建内网穿透服务
     - **花生壳**: 国内内网穿透工具

6. **防火墙配置**
   - Windows: 在「Windows Defender 防火墙」中允许 Node.js 应用
   - macOS: 在「系统设置 → 网络 → 防火墙」中允许 incoming connections
   - Linux: 配置 iptables 或 ufw 允许 3000 端口

### 使用方法

1. 打开 http://localhost:3000
2. 输入昵称，点击"进入聊天室"
3. 打开多个浏览器窗口，用不同昵称登录
4. 开始聊天！

## 📁 项目结构

```
/workspace/
├── server.js          # WebSocket 服务器端
├── app.js             # 前端 JavaScript（所有功能实现）
├── index.html         # 聊天界面（HTML + CSS）
├── package.json       # 项目配置文件
├── README.md          # 项目文档
└── uploads/           # 文件上传目录
```

## 🎨 界面预览

- **登录界面**: 输入昵称进入
- **聊天界面**:
  - 顶部：标题 + 主题切换 + 搜索 + 个人设置 + 通话 + 在线用户 + 房间 + 各种功能按钮
  - 中部：公告横幅 + 置顶消息栏 + 消息区域（支持多种消息类型）
  - 底部：表情 + 图片 + 文件 + 位置 + @all + 输入框 + 发送按钮

## ⌨️ 快捷键

- `Ctrl+Enter` - 发送消息
- `Esc` - 关闭当前弹窗/面板
- `↑/↓` - 在快捷回复面板中切换选项
- `/` - 快速打开搜索
- `Ctrl+S` - 打开设置
- `Ctrl+H` - 显示快捷键提示

## 🔧 自定义

### 修改端口
编辑 `server.js` 第 8 行：
```javascript
const PORT = 3000;  // 修改为你的端口
```

### 添加表情
编辑 `app.js` 的 `emojis` 数组：
```javascript
const emojis = ['😀', '😃', '...'];  // 添加更多表情
```

### 配置高德地图
编辑 `app.js` 中的地图相关代码，替换为您的高德地图 API Key

### WebRTC 配置
如需更好的 NAT 穿透，可以配置 STUN/TURN 服务器

## 📝 开发说明

### 最近更新

#### v1.9.1 (2026-12-01)
- ✅ **投票管理** - 创建者或管理员可结束/删除投票；结束后禁止继续投票，删除后同步移除投票与选票
- ✅ **投票结束状态持久化** - 新增 `ended` 字段（含旧库自动迁移），重连/重启后状态保留
- ✅ **昵称检查限流** - `/api/nickname/check` 按 IP 限流，默认 30 次/分钟，返回 429 与 `Retry-After`；可用 `NICKNAME_CHECK_LIMIT`、`NICKNAME_CHECK_WINDOW_MS` 调整
- ✅ **代理环境支持** - 设置 `CHAT_TRUST_PROXY=1` 后按 `X-Forwarded-For` 识别客户端 IP
- ✅ **限流降级** - 前端预检被限流时自动交给登录/改名时的服务端校验，不阻塞正常用户

#### v1.9.0 (2026-12-01)
- ✅ **昵称合规校验** - 登录与改名均由服务端强制校验，拦截违规词和疑似真实姓名
- ✅ **可维护词库** - `config/nickname-blacklist.txt` 维护违规词，`config/nickname-allowlist.txt` 处理误伤白名单，修改后最多 3 秒生效
- ✅ **改名确认机制** - 昵称修改改为服务端确认后再生效，违规改名不会再出现“本地改名成功、服务端拒绝”的错乱
- ✅ **即时提示** - 登录页新增昵称规则提示，提交前先走合规检查并给出明确原因

#### v1.8.1 (2026-12-01)
- ✅ **投票服务端** - 投票、选项与投票记录入库，创建/投票实时广播，重连或重启后可补拉
- ✅ **编辑消息持久化** - 编辑通过 WebSocket 提交并广播，历史记录保留编辑后内容与“已编辑”标记
- ✅ **私聊上滑分页** - 私聊首批加载 100 条，继续上滑按 `before_id` 加载更早记录
- 🐞 **重复消息与退出提示** - 增加登录单连接保护、系统提示去重，服务端按用户名合并多端连接，修复一条消息和退出提示显示两次
- 🐞 **在线列表异常** - 在线用户按用户名去重并过滤异常条目，修复“在线：3 人 null”
- 🐞 **空消息气泡** - 服务端拒绝空消息，前端跳过无实际内容的消息，避免空白气泡

#### v1.8.0 (2026-12-01)
- ✅ **消息持久化** - 接入 SQLite（better-sqlite3），群聊与私聊消息全部落库，重启不再清空
- ✅ **历史分页** - 新增 WebSocket `loadHistory` 与 `GET /api/history?before_id=` 游标分页，前端上滑加载更早消息并保持滚动位置
- ✅ **私聊历史补拉** - 打开私聊时自动拉取最近 100 条历史，换设备也能看到记录
- ✅ **语音消息** - 输入栏「按住说话」，MediaRecorder 录制 webm/opus（Safari 回落 mp4），气泡内播放并显示波形与时长
- ✅ **上传安全加固** - 保留原始扩展名，图片/文档/压缩包/音频白名单，单文件上限 25MB（`MAX_UPLOAD_MB` 可调），音频支持 Range 播放
- ✅ **Markdown 与代码块** - marked + DOMPurify + highlight.js，本地 vendor 托管，支持粗体、行内代码与围栏代码高亮
- ✅ **管理员角色** - 新增 admins 表，首个登录用户自动成为 owner，支持禁言/解禁/踢人/删除任意消息，公告可由管理员管理
- ✅ **Webhook 机器人频道** - 管理面板按房间生成 `POST /api/webhook/:token`，支持 JSON/表单/纯文本推送，消息落库并广播
- ✅ **房间口令** - 创建房间可设置口令（scrypt 加盐存储），房间列表显示 🔒，加入时校验，重启后仍有效
- ✅ **消息搜索** - SQLite LIKE 全量检索历史消息，支持按用户筛选，点击结果自动补拉上下文并定位
- ✅ **链接预览** - 服务端抓取 OG 标题/描述/图片，带超时、大小限制、重定向复检与内网地址拦截（SSRF 防护）
- ✅ **稳定性修复** - 补齐 WebRTC 信令转发、上传失败提示、消息去重与历史加载防抖
- ✅ **新增依赖** - better-sqlite3、busboy、marked、dompurify、highlight.js

#### v1.7.0 (2026-05-28)
- ✅ **下拉菜单面板显示修复** - 修复过滤、设备、加密、样式、用户颜色、背景按钮点击无界面问题
- ✅ **closeAllPanels 函数优化** - 添加缺失面板的关闭逻辑，防止元素引用错误
- ✅ **面板切换逻辑完善** - 点击下拉菜单时先关闭所有面板，确保只打开一个面板
- ✅ **背景设置面板修复** - 确认背景设置功能在设置面板中正常显示
- ✅ **所有面板完整性验证** - 确保所有面板元素都存在且功能正常

#### v1.6.0 (2026-05-22)
- ✅ **语音通话修复** - 修复麦克风不出声问题，添加详细的错误处理和权限检测
- ✅ **麦克风测试功能** - 在通话面板添加麦克风测试按钮，支持实时声音检测
- ✅ **昵称验证功能** - 登录时检查昵称长度(2-20字符)、格式(仅中文/英文/数字/下划线)和重复情况
- ✅ **WebRTC连接优化** - 添加更多STUN服务器，增强网络穿透能力
- ✅ **详细调试日志** - 在控制台输出完整的WebRTC连接过程，便于问题诊断
- ✅ **登录流程优化** - 只有在服务器确认登录成功后才隐藏登录界面
- ✅ **新增 loginFailed 消息类型** - 服务器可返回昵称重复等登录失败原因

#### v1.5.0 (2026-05-19)
- ✅ 修复 JavaScript 重复执行错误（`originalAddMessage` 声明重复）
- ✅ 更新网站图标（favicon）为小电视图标风格
- ✅ 优化头部布局，整合右侧按钮到聊天界面
- ✅ 扩大聊天容器尺寸，提升视觉体验
- ✅ 添加更多菜单，分类管理功能按钮
- ✅ 修复分支冲突问题

#### v1.4.0 (2026-05-18)
- ✅ 完整深色主题升级
- ✅ 美化聊天室界面
- ✅ 优化整体视觉效果

### WebSocket 消息类型

| 类型 | 方向 | 说明 |
|------|------|------|
| `login` | 客户端→服务器 | 用户登录 |
| `message` | 双向 | 聊天消息 |
| `imageMessage` | 双向 | 图片消息 |
| `fileMessage` | 双向 | 文件消息 |
| `locationMessage` | 双向 | 位置消息 |
| `privateMessage` | 双向 | 私聊消息 |
| `privateFileMessage` | 双向 | 私聊文件消息 |
| `typing` | 客户端→服务器 | 输入状态 |
| `stopTyping` | 客户端→服务器 | 停止输入 |
| `recall` | 客户端→服务器 | 撤回消息 |
| `readMessage` | 客户端→服务器 | 消息已读 |
| `createRoom` | 客户端→服务器 | 创建房间 |
| `joinRoom` | 客户端→服务器 | 加入房间 |
| `updateProfile` | 客户端→服务器 | 更新个人资料 |
| `addReaction` | 客户端→服务器 | 添加消息反应 |
| `pinMessage` | 客户端→服务器 | 置顶消息 |
| `unpinMessage` | 客户端→服务器 | 取消置顶 |
| `callOffer` | 客户端→服务器 | 发起通话请求 |
| `callAnswer` | 客户端→服务器 | 接受通话 |
| `callReject` | 客户端→服务器 | 拒绝通话 |
| `callEnd` | 客户端→服务器 | 结束通话 |
| `webrtcOffer` | 客户端→服务器 | WebRTC offer |
| `webrtcAnswer` | 客户端→服务器 | WebRTC answer |
| `webrtcIceCandidate` | 双向 | ICE candidate |
| `announcement` | 双向 | 群公告 |
| `vote` | 双向 | 投票消息 |
| `report` | 客户端→服务器 | 举报消息 |
| `system` | 服务器→客户端 | 系统通知 |
| `loginFailed` | 服务器→客户端 | 登录失败（昵称重复等） |
| `loginSuccess` | 服务器→客户端 | 登录成功 |
| `messageRecalled` | 服务器→客户端 | 消息被撤回 |
| `messageRead` | 服务器→客户端 | 消息被已读 |
| `roomCreated` | 服务器→客户端 | 房间创建成功 |
| `joinedRoom` | 服务器→客户端 | 加入房间成功 |
| `reactionAdded` | 服务器→客户端 | 反应已添加 |
| `pinMessage` | 服务器→客户端 | 消息已置顶 |
| `unpinMessage` | 服务器→客户端 | 消息已取消置顶 |
| `pinnedMessages` | 服务器→客户端 | 初始化置顶消息 |
| `profileUpdated` | 服务器→客户端 | 资料已更新 |
| `callOffer` | 服务器→客户端 | 收到通话邀请 |
| `callAnswer` | 服务器→客户端 | 通话已被接受 |
| `callReject` | 服务器→客户端 | 通话已被拒绝 |
| `callEnd` | 服务器→客户端 | 通话已结束 |

### 数据存储

- **localStorage**: 保存聊天记录、主题偏好、自定义设置、黑名单、星标消息、快捷回复、用户颜色、背景设置等
- **服务器内存**: 保存当前在线用户列表、房间信息、消息历史、置顶消息、投票数据、公告数据

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

## 📄 许可证

MIT License

## 👤 作者

极简聊天室开发团队

## 📧 联系方式

如有问题，请提交 Issue 或联系开发者。
