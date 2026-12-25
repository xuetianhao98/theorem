---
name: write-post
description: >-
  Use this skill when creating a new blog post, editing or updating an existing post,
  publishing a draft, adding cover images, callout notes, side-by-side photos, or SVG
  diagrams, or validating post frontmatter in the Theorem Astro blog.
---

# 博客文章新建、排版与发布

在 Theorem 博客中新建、修改或发布文章时遵循本流程。`npm run new` 的完整参考见 [docs/new-post-tool.md](../../../docs/new-post-tool.md)。

## 1. 新建文章（必须使用脚手架）

新建文章时**始终使用 `npm run new`**，不要手写 frontmatter：

```bash
npm run new -- <slug> --title "<标题>" --category <分类> [选项]
```

> `npm run new` 后面的 `--` 不能省略，否则参数会被 npm 拦截而传不到 `scripts/new-post.mjs`。

### 常用参数

| 参数 | 必填 | 说明 |
|---|---|---|
| `<slug>` | 是 | 文件名与 URL，格式必须满足 `^[a-z0-9]+(-[a-z0-9]+)*$` |
| `--title` | 是 | 文章标题（脚本使用 `JSON.stringify` 转义，含冒号、引号、`#` 或纯数字均安全） |
| `--category` | 是 | `tech`（技术）/ `travel`（游记）/ `life`（日常）/ `reading`（读书） |
| `--summary` | 否 | 一句话摘要；未传时留空，**发布前务必补齐**（否则列表页和 RSS 描述为空） |
| `--tags` | 否 | 逗号分隔，中英文逗号均可，如 `"C++,Astro"` |
| `--date` | 否 | `YYYY-MM-DD`，默认本地时区今天 |
| `--draft` | 否 | 写入 `draft: true`，仅在 `npm run dev` 下可见；**未写完的文章务必加上** |
| `--dir` | 否 | 生成 `src/content/posts/<slug>/index.md`，**含本地图片或头图时使用** |
| `--icon` | 否 | 覆盖分类默认图标（脚本**不校验**图标是否存在，传入前先核对下方列表） |
| `--location` | 否 | 游记地点（`travel` 分类会显示在文章顶部 kicker 中） |
| `--book` / `--author` | 否 | 读书笔记的书名与作者，**二者必须同时提供** |

### 可用图标 ID（定义于 `public/icons.svg`）

- 分类默认图标：`i-code`（tech）、`i-hill`（travel）、`i-cup`（life）、`i-book`（reading）
- 其他可用图标：`i-horizon`、`i-lost`、`i-mark`、`i-tip`、`i-warn`、`i-candle`

### 示例

```bash
# 普通技术文章
npm run new -- my-new-post --title "文章标题" --category tech --tags "C++,Astro" --summary "一句话摘要"

# 带图片的游记（使用 --dir 将图片与 index.md 放在一起）
npm run new -- qingdao-trip --title "青岛三日" --category travel --location "青岛" --dir

# 读书笔记草稿
npm run new -- some-book --title "读《某书》" --category reading --book "某书" --author "某作者" --draft
```

> `<slug>.md` 与 `<slug>/` 对应同一 URL `/posts/<slug>/`，脚本会同时检查二者防冲突，不会覆盖已有文件。

## 2. 手动补充的 Frontmatter 字段

以下字段在 `src/content.config.ts` 中受支持，但没有对应的 `npm run new` 参数，按需手动添加到文件头：

- `cover: ./cover.jpg`：文章头图（推荐 16:9，页面按 `aspect-ratio: 16 / 9` 裁切）。**图片文件必须已存在**，否则 `npm run build` 会失败；应配合 `--dir` 将图片与 `index.md` 放同一目录。
- `coverCaption: "..."`：头图图注（同时作为头图 `alt`）。
- `updated: YYYY-MM-DD`：改动**已发布**文章时添加。文章页仅在 `updated` **严格晚于** `date` 时显示「更新于 YYYY-MM-DD」，发布当天的小修无需添加。
- `book.finished: YYYY-MM-DD`：读书笔记读完日期，写在 `book` 对象内，如 `book: { title: "书名", author: "作者", finished: 2026-12-01 }`。
- `tone: quiet`：开启单篇素色氛围模式，将页面背景与点缀色退为中性素灰（适合纪念、哀悼等沉静主题文章）。

## 3. 正文特殊写法与渲染规则

样式定义在 `src/pages/posts/[...slug].astro` 与 `src/styles/global.css`：

- **提示框**：使用 `<div class="note tip">`（提示）或 `<div class="note warn">`（注意），**标签内外各空一行**以保证内部 Markdown 正常解析：

  ```markdown
  <div class="note tip">

  这里写提示内容，支持 **加粗** 和 `行内代码`。

  </div>
  ```

- **双图并排**：在 `<div class="pair">` 中放入两张图片（双栏显示，单张按 `4:5` 裁切）：

  ```markdown
  <div class="pair">

  ![图一说明](./a.jpg)
  ![图二说明](./b.jpg)

  </div>
  ```

- **手绘示意图**：使用 `<svg class="diagram">`，线条元素加 `class="ink"`，浅色填充元素可加 `class="fillsoft"`。
- **文末极简尾饰**：使用 `<div class="coda" aria-hidden="true">` 包裹小尺寸图标（如复用 `/icons.svg#i-candle`），渲染为居中尾饰与两侧细灰线。
- **自动排版行为**：
  - **目录（TOC）**：非 `travel` 分类且包含至少 3 个二级标题（`##`）时自动显示右侧目录。
  - **游记统计**：`travel` 分类元信息显示照片数量（正文 `![` 数量 + `cover`），其他分类显示字数与预计阅读时间。
  - **发布草稿**：文章写完确认发布前，删掉文件头中的 `draft: true` 并检查 `summary` 非空。

## 4. 校验与预览

每次新增或修改文章后，执行构建验证 frontmatter schema、图片路径与静态产物：

```bash
ASTRO_TELEMETRY_DISABLED=1 npm run build
```

（在非受限终端也可直接运行 `npm run build`；加上 `ASTRO_TELEMETRY_DISABLED=1` 可避免沙箱环境下 `@astrojs/telemetry` 写入 `~/.config/astro` 失败。）

如需在浏览器中本地检查排版或草稿效果，运行 `npm run dev` 并访问 `http://localhost:4321`。
