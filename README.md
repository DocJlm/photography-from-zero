# 光影课堂 · 从零基础到专业级的摄影学习站

一个面向零基础学习者的中文摄影学习网站：8 个阶段、73 课时、6 个器材选型页面、3 个互动练习工具。纯静态站点，没有后端、没有数据库、没有登录；学习进度保存在浏览器本地，可以导出和导入。

## 目录结构

```
sheying/
├── content/                 # 内容源（Markdown），改这里
│   ├── site.json            # 站点配置：阶段、课时、器材页、工具的 id 与顺序
│   ├── lessons/<阶段id>/<课时id>.md
│   ├── gear/<页面id>.md
│   ├── exercises/framing.json   # 取景构图练习题库
│   ├── credits/*.json       # 每张真实照片的作者、来源、许可
│   ├── AUTHORING.md         # 课时写作规范
│   ├── AUTHORING-GEAR.md    # 器材库写作规范
│   └── EXAMPLES/lesson-example.md
├── src/
│   ├── templates/           # HTML 模板
│   ├── assets/css/style.css
│   ├── assets/js/           # progress.js、app.js、quiz.js、search.js、sim-*.js
│   └── assets/img/          # 图片：真实照片（CC0/公有领域/CC BY）与自绘 SVG
├── tools/                   # 构建、校验、配图检索、验收脚本
├── docs/                    # 构建产物，也是 GitHub Pages 的发布目录
├── CREDITS.md               # 图片来源与许可（由 tools/credits.mjs 自动生成）
├── PROGRESS.md              # 每轮迭代记录
└── README.md
```

## 本地预览

最省事的办法：直接双击 `docs/index.html`，网站可以离线打开（数据用 `<script>` 加载，不依赖服务器）。

想用本地服务器预览：

```bash
node tools/serve.mjs 4173     # 然后打开 http://127.0.0.1:4173/
```

## 改内容后重新生成

```bash
node tools/build.mjs          # 把 content/ 渲染成 docs/，同时更新 CREDITS.md
```

构建是零依赖的，只需要 Node.js 18 或更高版本。缺内容的课时会自动生成占位页，所以任何时刻网站都可用。

下面这些命令需要先装开发依赖（只在验收和配图时用到）：

```bash
npm install                   # puppeteer-core 与 lighthouse
```

## 校验与验收

```bash
node tools/check-stage.mjs <阶段id>     # 只读校验某个阶段的课时
node tools/check-gear.mjs [页面id ...]  # 只读校验器材库页面
node tools/credits.mjs --check          # 核对每张照片都有作者、来源、许可
node tools/balance-quiz.mjs             # 报告测验答案位置过于集中的课时（加 --write 改写）
node tools/verify.mjs                   # 全站验收：链接与本地化、逐页控制台与布局、交互与进度、离线打开
node tools/lighthouse.mjs [--desktop]   # Lighthouse 性能与可访问性
```

`tools/verify.mjs` 和 `tools/lighthouse.mjs` 需要本机装有 Chrome，路径可用环境变量 `CHROME_PATH` 指定。

## 配图

```bash
node tools/image.mjs search "<英文检索词>" --limit 6 --slug <课时id>
node tools/image.mjs pick <课时id> <编号> --slug <课时id>
```

工具只接受 CC0、公有领域、CC BY 三类许可的真实照片，下载后自动把作者、来源、许可写进 `content/credits/<阶段id>.json`。抽象概念用正文里的 ```svg 代码块自绘。

## 更新与发布

发布目录是 `docs/`，GitHub Pages 直接把它作为站点根目录。更新流程：

1. 改 `content/` 下的 Markdown 或 `src/` 下的模板、样式、脚本。
2. 运行 `node tools/build.mjs` 重新生成 `docs/` 与 `CREDITS.md`。
3. 运行 `node tools/verify.mjs`（或至少 `node tools/credits.mjs --check`）确认没有断链和缺失登记。
4. 提交并推送：

```bash
git add -A
git commit -m "更新内容"
git push
```

推送后 GitHub Pages 会自动重新部署，通常一两分钟内生效。

## 许可

- 站内真实照片的作者、来源与许可见 `CREDITS.md` 和站内「图片来源与许可」页面。
- 站内示意图（SVG、Canvas）均为本站自绘。
- 课程文字为本站原创内容。
