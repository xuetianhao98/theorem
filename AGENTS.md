# Theorem

Theo 的个人中文博客（https://xuethlovelicy.xyz ）。使用 Astro 生成纯静态页面，部署在 Cloudflare Workers 的静态资源托管上，无服务端代码。

## 常用命令

```bash
npm install
npm run dev      # 本地预览 http://localhost:4321，会显示草稿（draft: true）
npm run build    # 输出到 dist/，同时按 Zod schema 校验文章文件头和本地图片；项目没有测试，改动后必须用它验证
ASTRO_TELEMETRY_DISABLED=1 npm run build   # 沙箱/无 HOME 写权限环境下避免 @astrojs/telemetry 写 ~/.config/astro 报错
npm run new -- <slug> --title <标题> --category <分类>   # 新建文章（不可省略 --）
```

## 部署约束

- `main` 分支有新提交时，由 Cloudflare Workers Builds 自动构建并部署，其他分支不会触发。
- 构建与部署配置位于 Cloudflare 控制台，不在仓库中；因此没有 GitHub Actions workflow，也不需要 GitHub Secrets。
- 部署结果可在 GitHub 提交的检查记录（`Workers Builds: theorem`）查看。
- **禁止新增 GitHub Actions 部署流程**，否则会导致重复部署。

## 目录结构

- `src/content/posts/`：文章目录，格式为 `<slug>.md` 或 `<slug>/index.md`（带本地图片时使用目录形式）
- `src/content.config.ts`：文章文件头（frontmatter）的 Zod schema 定义
- `src/pages/`：静态路由（首页、文章列表与详情、分类、标签、RSS、关于页、404）
- `src/components/`、`src/layouts/`：组件与基础布局
- `src/lib/site.ts`：站点信息、分类元数据、文章查询（`getPosts`）、日期格式化、字数与阅读时长计算、URL 工具
- `src/lib/shiki-theme.js`：代码高亮主题（浅色 5 色方案）
- `src/styles/global.css`：颜色、字体、版心宽度、间距等设计变量（仅浅色模式 `color-scheme: light`）
- `src/styles/post.css`：文章页排版与布局样式（线上文章页与本地写作台预览区共用）
- `public/icons.svg`：手绘图标 SVG sprite（正文提示框的 mask 图标另存为 `public/icons/tip.svg` 和 `public/icons/warn.svg`）
- `scripts/new-post.mjs`：新建文章脚手架脚本（通过 `npm run new` 调用）
- `scripts/studio/`：仅在 `npm run dev` 时启用的本地写作台（`/_studio/`）与渲染/读写中间件
- `wrangler.jsonc`：Cloudflare Workers 静态资源托管配置（`./dist`，强制尾斜杠、404 页面）
- `docs/`：项目工具与维护文档

## 关键架构约定与联动修改

- **新建与编辑文章**：新建文章必须使用 `npm run new -- ...`，不要手写文件头。处理文章新建、修改、排版或发布时，请使用工作区 Skill `write-post`（`.agents/skills/write-post/SKILL.md`）。
- **分类定义四处同步**：分类列表（`tech` / `travel` / `life` / `reading`）同时维护在以下四处（脚本无法导入 `astro:content`），增删分类时须同步更新：
  1. `src/content.config.ts` 的 `category` 枚举
  2. `scripts/new-post.mjs` 的 `CATEGORIES`
  3. `src/lib/site.ts` 的 `CATEGORIES`
  4. `scripts/studio/server.mjs` 的 `CATEGORIES`
- **Schema 与脚本/文档同步**：修改 `src/content.config.ts` 的文章文件头 schema 时，须同步检查 `scripts/new-post.mjs`、`docs/new-post-tool.md` 以及 `.agents/skills/write-post/SKILL.md`。
- **手绘图标尺寸约定**：`src/components/Icon.astro` 中硬编码了 `48x32` viewBox 的图标列表（`i-mark`、`i-tip`、`i-warn`），其余图标默认使用 `120x80`。在 `public/icons.svg` 新增非 `120x80` 图标时需同步更新 `Icon.astro`。
- **路由与静态生成**：`astro.config.mjs` 开启了 `trailingSlash: 'always'` 和 `build.inlineStylesheets: 'never'`，站内链接保持尾斜杠格式（如 `/posts/<slug>/`、`/categories/<cat>/`、`/tags/<tag>/`）。

## 文档与知识维护

- [新建文章工具](docs/new-post-tool.md)：`npm run new` 的完整参数、示例、报错行为与维护说明。
- [README.md](README.md)：面向人的项目说明与文章正文特殊写法速查。
- 新增 `docs/` 文档时，在本文件补充索引；工具行为、schema 或写作规范变化时，同步更新对应文档与 `.agents/skills/` 下的 Skill。
