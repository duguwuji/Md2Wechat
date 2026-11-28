# Md2Wechat（公众号排版器）

基于 `md.iotrfid.top` 线上单文件版重构的模块化、零第三方构建依赖纯前端微信公众号 Markdown 排版器。

## 功能特性

- **29 套排版样式 + 3 套行业深度模板**：内置「RFID·AI 产业研究」专属主题（配顶部快捷组件胶囊栏，提供「产业/场景深度研究」「上市公司财报拆解」「芯片/硬件选型横评」3 套垂直模板，支持 `[!要点]`、`[!指标]`、`[!测算]`、`[!预期差]`、`[!案例]`、`[!结论]`、`[!风险]`、`[!免责]` 等研报级 Callout、等宽数字看板、二次粘贴还原与「隐藏首行 H1」）、20 套精选样式（移植自 [huasheng_editor](https://github.com/alchaincyf/huasheng_editor)，MIT License）、8 套支持主题色与字号自定义的可调配色样式。
- **富文本智能粘贴**：支持直接粘贴飞书、Notion、Word、Google 文档内容并自动转换为 Markdown；截图可直接粘贴，本地图片文件可拖入并自动压缩存入浏览器 `IndexedDB`。
- **多视图实时预览与多端导出**：右侧预览支持「手机 `430px` / 适中 `600px` / 宽屏 `720px`（1:1 还原电脑端微信 `677px` 正文宽度）」一键切换与中间分隔条自由拖拽调宽；支持一键「复制到公众号」（全内联样式 + 本地/外链图片自动内嵌 Data URL）、一键「复制到 X」（X Articles 兼容格式）、导出独立离线 HTML。
- **本地历史与隐私**：最近 20 篇文章及收藏样式保存在浏览器本地 `localStorage` 与 `IndexedDB`，文章正文不会上传到任何后端服务器。

## 目录结构

```text
├── package.json
├── LICENSE                    # 项目 MIT 许可证
├── LICENSE-huasheng.txt       # huasheng_editor MIT 许可
├── THIRD_PARTY_NOTICES.md     # 第三方库版权与许可声明
├── .github/workflows/ci.yml   # GitHub Actions 自动化构建与测试
├── public/
│   ├── _headers               # Cloudflare Pages 安全响应头与缓存策略
│   ├── favicon.png            # 应用图标
│   ├── robots.txt
│   └── sitemap.xml
├── src/
│   ├── index.html             # 主页面（含 SEO/OG meta、无内联 JS、移动端视图切换 Tab）
│   ├── styles.css             # 界面样式与响应式布局
│   ├── hs-styles.js           # 20 套精选样式主题
│   ├── engine.js              # Markdown 预处理、HTML 清洗与内联样式排版引擎
│   ├── templates.js           # 专属研究模板
│   ├── editor.js              # 编辑器交互、IDB 图片管理与 GC、剪贴板与导出逻辑
│   └── lib/                   # 第三方浏览器库（marked, highlight.js, mammoth, turndown）
├── extension/                 # Chrome Manifest V3 扩展专属文件
│   ├── manifest.json          # MV3 清单（Side Panel + 最小权限 + 可选跨域拉图）
│   ├── background.js          # Service Worker：侧边栏开关、右键选区导入、跨域图片代拉取
│   ├── content-mp.js          # 微信公众号后台正文注入脚本
│   └── icons/                 # 16 / 32 / 48 / 128 px 扩展图标
├── scripts/
│   ├── build.mjs              # 构建 Web 版 dist/ 与 release/md2wechat-standalone.html
│   ├── build-ext.mjs          # 构建扩展目录 dist-ext/ 与 release/md2wechat-chrome-ext.zip
│   └── dev.mjs                # 本地静态预览服务（附带 _headers 安全头）
└── tests/
    └── verify.mjs             # 语法检查、引擎单元测试与构建产物回归检查
```

## 本地开发与验证

需要 Node.js `>= 20.0.0`，无需安装任何 npm 依赖：

```bash
npm run build   # 生成 dist/ 与 release/md2wechat-standalone.html
npm test        # 运行语法校验、引擎单元测试与构建产物检查
npm run dev     # 启动本地预览服务 http://127.0.0.1:4173
npm run deploy  # 构建、测试并部署至 Cloudflare Pages (wechat-md)
```

## 重构修复清单

1. **移动端与窄屏布局**：`<= 960px` 改为「编辑 Markdown / 实时预览」Tab 切换，消除双栏挤压与工具栏重叠。
2. **导出 HTML 裂图修复**：导出 HTML 前自动等待本地图片加载并将 `img://` / `blob:` 内嵌为 Data URL，同时清洗下载文件名中的非法字符。
3. **内联 `style` 属性双引号修复**：将 `FONT`/`SERIF`/`MONO` 字体栈改为单引号，Mac 代码块头部、指标看板与脚注改用 DOM API 构建，消除畸形属性截断。
4. **代码块保护**：将全局 `****` 与水平线正则移入围栏代码块/行内代码拆分之后执行，防止代码块内容被静默删改。
5. **图片加载竞态与存储回收**：`copyWechat()` 显式等待 `ensureImages()`；新增 `IndexedDB` 孤立图片垃圾回收（GC）与 `ObjectURL` 释放；base64 转存失败时不写回 `localStorage`。
6. **安全与兼容性**：新增 `public/_headers`（CSP、HSTS、`X-Frame-Options`、`Permissions-Policy`）、`<img>` 协议白名单（拦截 `data:image/svg+xml` / `javascript:` 等）、移除正则后行断言以兼容旧版 Safari、移除 `window.__wx` 调试句柄、并发拉取外链图片（4 路并发、4s 超时）。
7. **首屏性能与细节**：`mammoth.browser.min.js`（~396 KB）改为导入 `.docx` 时按需加载；修复英文图注正则误伤；清理微信编辑器不兼容的主题 CSS 与失效字体；补齐无障碍标签与 SEO/OG 信息。

## 部署与 Chrome 扩展使用

### Web 部署
直接将 `dist/` 目录部署至 Cloudflare Pages（自动读取 `dist/_headers`、`robots.txt`、`sitemap.xml`），或运行 `npm run deploy`。若需本地双击离线使用，可直接打开 `release/md2wechat-standalone.html`。

### Chrome 浏览器扩展（Manifest V3）
运行 `npm run build`（或 `npm run build:ext`）后会生成：
- `dist-ext/`：未打包扩展目录（本地开发/自用加载）；
- `release/md2wechat-chrome-ext.zip`：可直接提交至 Chrome Web Store 的商店发布包。

**本地加载方法**：
1. 打开 `chrome://extensions`，开启右上角「开发者模式」；
2. 点击「加载已解压的扩展程序」，选择本仓库下的 `dist-ext/` 目录；
3. 点击浏览器工具栏扩展图标即可在右侧呼出排版侧边栏（也可点侧边栏右上角 `↗ 全屏` 打开双栏大屏）；
4. 在任意网页选中图文后右键点击「发送到公众号排版器」，即可自动转换为 Markdown；打开 `mp.weixin.qq.com` 图文草稿页时，预览栏会出现蓝色「填入公众号」按钮，支持一键填入正文。

## 许可证

本项目采用 [MIT License](./LICENSE) 开源；内置精选样式主题与第三方浏览器库的版权及许可信息见 [LICENSE-huasheng.txt](./LICENSE-huasheng.txt) 与 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
