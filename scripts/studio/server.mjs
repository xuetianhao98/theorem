import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { createSatteriMarkdownProcessor } from '@astrojs/markdown-satteri';
import theoremTheme from '../../src/lib/shiki-theme.js';

// 分类定义与 src/content.config.ts、src/lib/site.ts、scripts/new-post.mjs 保持同步。
export const CATEGORIES = {
  tech: { name: '技术', icon: 'i-code', blurb: '写代码时想明白的事' },
  travel: { name: '游记', icon: 'i-hill', blurb: '路上看到的风景' },
  life: { name: '日常', icon: 'i-cup', blurb: '一些平常的日子' },
  reading: { name: '读书', icon: 'i-book', blurb: '读过的书和留下的话' },
};

const CATEGORY_KEYS = Object.keys(CATEGORIES);
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KNOWN_FM_KEYS = new Set([
  'title',
  'date',
  'updated',
  'category',
  'tags',
  'summary',
  'draft',
  'icon',
  'location',
  'book',
]);

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const POSTS_DIR = join(ROOT, 'src/content/posts');
const STUDIO_DIR = fileURLToPath(new URL('.', import.meta.url));
const STYLES_DIR = join(ROOT, 'src/styles');
const ICONS_FILE = join(ROOT, 'public/icons.svg');

const pad = (n) => String(n).padStart(2, '0');

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value);
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}

function normalizeDateField(val) {
  if (val instanceof Date && !Number.isNaN(val.valueOf())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'string') return val.trim();
  return '';
}

/** 字数：汉字按字计，其余按词计；代码块不计入（与 src/lib/site.ts 保持一致）。 */
function wordCount(body = '') {
  const text = body.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  const cjk = text.match(/[㐀-鿿豈-﫿]/g)?.length ?? 0;
  const latin = text.replace(/[㐀-鿿豈-﫿]/g, ' ').match(/[A-Za-z0-9]+/g)?.length ?? 0;
  return cjk + latin;
}

function readMinutes(count) {
  return Math.max(1, Math.round(count / 350));
}

function parseIcons() {
  if (!existsSync(ICONS_FILE)) return [];
  const raw = readFileSync(ICONS_FILE, 'utf8');
  const icons = [];
  const re = /<symbol\s+[^>]*id="([^"]+)"[^>]*viewBox="([^"]+)"[^>]*>/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    icons.push({ id: m[1], viewBox: m[2] });
  }
  return icons;
}

function normalizeFrontmatter(data = {}) {
  const tags = Array.isArray(data.tags)
    ? data.tags.map((t) => String(t).trim()).filter(Boolean)
    : typeof data.tags === 'string'
      ? data.tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean)
      : [];

  let book = null;
  if (data.book && typeof data.book === 'object') {
    const bt = String(data.book.title ?? '').trim();
    const ba = String(data.book.author ?? '').trim();
    const bf = normalizeDateField(data.book.finished);
    if (bt || ba || bf) {
      book = { title: bt, author: ba, finished: bf };
    }
  }

  return {
    title: String(data.title ?? ''),
    date: normalizeDateField(data.date),
    updated: normalizeDateField(data.updated),
    category: CATEGORY_KEYS.includes(data.category) ? data.category : String(data.category ?? 'tech'),
    tags,
    summary: String(data.summary ?? ''),
    draft: Boolean(data.draft),
    icon: data.icon ? String(data.icon).trim() : '',
    location: data.location ? String(data.location).trim() : '',
    book,
  };
}

function parseFrontmatter(raw) {
  const match = raw.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return {
      frontmatter: normalizeFrontmatter({}),
      extraFrontmatter: {},
      body: raw,
    };
  }
  const parsed = YAML.parse(match[1]) ?? {};
  const extraFrontmatter = {};
  if (parsed && typeof parsed === 'object') {
    for (const [key, val] of Object.entries(parsed)) {
      if (!KNOWN_FM_KEYS.has(key)) {
        extraFrontmatter[key] = val;
      }
    }
  }
  const body = raw.slice(match[0].length);
  return {
    frontmatter: normalizeFrontmatter(parsed),
    extraFrontmatter,
    body,
  };
}

function validatePostInput(fm, { slug = '', checkSlug = false } = {}) {
  const errors = [];
  const warnings = [];

  if (checkSlug) {
    if (!slug) {
      errors.push('缺少 slug');
    } else if (!SLUG_RE.test(slug)) {
      errors.push('slug 只能包含小写字母、数字和连字符（如 my-new-post）');
    }
  }

  if (!String(fm.title ?? '').trim()) {
    errors.push('标题不能为空');
  }

  if (!CATEGORY_KEYS.includes(fm.category)) {
    errors.push(`分类必须是 ${CATEGORY_KEYS.join(' / ')} 之一`);
  }

  if (!isValidDate(fm.date)) {
    errors.push('发布日期必须是有效的 YYYY-MM-DD 格式');
  }

  if (fm.updated && !isValidDate(fm.updated)) {
    errors.push('更新日期必须是有效的 YYYY-MM-DD 格式');
  }

  if (fm.book) {
    const hasTitle = Boolean(String(fm.book.title ?? '').trim());
    const hasAuthor = Boolean(String(fm.book.author ?? '').trim());
    if (hasTitle !== hasAuthor) {
      errors.push('读书笔记的书名与作者须同时填写');
    }
    if (fm.book.finished && !isValidDate(fm.book.finished)) {
      errors.push('读完日期必须是有效的 YYYY-MM-DD 格式');
    }
  }

  if (!String(fm.summary ?? '').trim()) {
    warnings.push('摘要为空：文章列表和 RSS 描述将留空');
  }

  if (fm.updated && isValidDate(fm.updated) && isValidDate(fm.date) && fm.updated <= fm.date) {
    warnings.push('更新日期不晚于发布日期：线上文章页不会显示「更新于」');
  }

  return { errors, warnings };
}

function serializePost(fm, body = '', extraFrontmatter = {}) {
  const str = JSON.stringify;
  const tags = Array.isArray(fm.tags)
    ? fm.tags.map((t) => String(t).trim()).filter(Boolean)
    : [];

  const lines = [
    '---',
    `title: ${str(String(fm.title ?? '').trim())}`,
    `date: ${fm.date}`,
  ];
  if (fm.updated) lines.push(`updated: ${fm.updated}`);
  lines.push(`category: ${fm.category}`);
  lines.push(`tags: [${tags.map(str).join(', ')}]`);
  lines.push(`summary: ${str(String(fm.summary ?? '').trim())}`);
  if (fm.draft) lines.push('draft: true');
  if (fm.icon) lines.push(`icon: ${str(fm.icon)}`);
  if (fm.location) lines.push(`location: ${str(fm.location)}`);
  if (fm.book && fm.book.title && fm.book.author) {
    const parts = [`title: ${str(fm.book.title)}`, `author: ${str(fm.book.author)}`];
    if (fm.book.finished) parts.push(`finished: ${fm.book.finished}`);
    lines.push(`book: { ${parts.join(', ')} }`);
  }

  if (extraFrontmatter && typeof extraFrontmatter === 'object' && Object.keys(extraFrontmatter).length > 0) {
    const extraYaml = YAML.stringify(extraFrontmatter).trimEnd();
    if (extraYaml) lines.push(extraYaml);
  }

  lines.push('---');
  const normalizedBody = String(body ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^\n+/, '')
    .replace(/\n*$/, '\n');

  return `${lines.join('\n')}\n\n${normalizedBody === '\n' ? '' : normalizedBody}`;
}

function resolvePostFile(slug) {
  if (!SLUG_RE.test(slug)) return null;
  const flat = join(POSTS_DIR, `${slug}.md`);
  if (existsSync(flat)) return { filePath: flat, isDir: false };
  const nested = join(POSTS_DIR, slug, 'index.md');
  if (existsSync(nested)) return { filePath: nested, isDir: true };
  return null;
}

function listPosts() {
  if (!existsSync(POSTS_DIR)) return [];
  const entries = readdirSync(POSTS_DIR, { withFileTypes: true });
  const posts = [];

  for (const entry of entries) {
    let slug = null;
    let filePath = null;
    let isDir = false;

    if (entry.isFile() && entry.name.endsWith('.md')) {
      slug = entry.name.slice(0, -3);
      filePath = join(POSTS_DIR, entry.name);
    } else if (entry.isDirectory()) {
      const candidate = join(POSTS_DIR, entry.name, 'index.md');
      if (existsSync(candidate)) {
        slug = entry.name;
        filePath = candidate;
        isDir = true;
      }
    }

    if (!slug || !filePath || !SLUG_RE.test(slug)) continue;
    const raw = readFileSync(filePath, 'utf8');
    const { frontmatter } = parseFrontmatter(raw);
    posts.push({
      slug,
      filePath: relative(ROOT, filePath),
      isDir,
      title: frontmatter.title || slug,
      date: frontmatter.date,
      updated: frontmatter.updated,
      category: frontmatter.category,
      tags: frontmatter.tags,
      summary: frontmatter.summary,
      draft: frontmatter.draft,
    });
  }

  return posts.sort((a, b) => {
    const da = a.date || '';
    const db = b.date || '';
    if (da !== db) return db.localeCompare(da);
    return a.slug.localeCompare(b.slug);
  });
}

let processorPromise;
function getMarkdownProcessor() {
  if (!processorPromise) {
    processorPromise = createSatteriMarkdownProcessor({
      shikiConfig: { theme: theoremTheme, wrap: false },
    });
  }
  return processorPromise;
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function sendFile(res, filePath, contentType) {
  if (!existsSync(filePath)) {
    res.statusCode = 404;
    res.setHeader('Cache-Control', 'no-store');
    res.end('Not Found');
    return;
  }
  const content = readFileSync(filePath);
  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'no-store');
  res.end(content);
}

function readJsonBody(req, maxBytes = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('请求体过大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('无效的 JSON 请求体'), { status: 400 }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

export function createStudioPlugin() {
  return {
    name: 'theorem-studio-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://localhost');
        const pathname = url.pathname;
        const method = (req.method || 'GET').toUpperCase();

        if (pathname === '/_studio' && method === 'GET') {
          res.statusCode = 302;
          res.setHeader('Location', '/_studio/');
          res.setHeader('Cache-Control', 'no-store');
          res.end();
          return;
        }

        if (pathname === '/_studio/' && method === 'GET') {
          sendFile(res, join(STUDIO_DIR, 'index.html'), 'text/html; charset=utf-8');
          return;
        }

        if (!pathname.startsWith('/__studio/')) {
          next();
          return;
        }

        try {
          if (method === 'GET' && pathname === '/__studio/studio.css') {
            sendFile(res, join(STUDIO_DIR, 'studio.css'), 'text/css; charset=utf-8');
            return;
          }
          if (method === 'GET' && pathname === '/__studio/global.css') {
            sendFile(res, join(STYLES_DIR, 'global.css'), 'text/css; charset=utf-8');
            return;
          }
          if (method === 'GET' && pathname === '/__studio/post.css') {
            sendFile(res, join(STYLES_DIR, 'post.css'), 'text/css; charset=utf-8');
            return;
          }
          if (method === 'GET' && pathname === '/__studio/client.js') {
            sendFile(res, join(STUDIO_DIR, 'client.js'), 'application/javascript; charset=utf-8');
            return;
          }

          if (method === 'GET' && pathname === '/__studio/api/meta') {
            sendJson(res, 200, {
              site: { name: 'Theorem', author: 'Theo' },
              categories: CATEGORIES,
              icons: parseIcons(),
              today: today(),
            });
            return;
          }

          if (method === 'GET' && pathname === '/__studio/api/posts') {
            sendJson(res, 200, { posts: listPosts() });
            return;
          }

          if (method === 'POST' && pathname === '/__studio/api/posts') {
            const payload = await readJsonBody(req);
            const slug = String(payload.slug ?? '').trim();
            const fm = normalizeFrontmatter(payload.frontmatter ?? {});
            const body = String(payload.body ?? '');
            const extra = payload.extraFrontmatter && typeof payload.extraFrontmatter === 'object' ? payload.extraFrontmatter : {};

            const { errors } = validatePostInput(fm, { slug, checkSlug: true });
            if (errors.length > 0) {
              sendJson(res, 400, { error: errors[0], errors });
              return;
            }

            const flat = join(POSTS_DIR, `${slug}.md`);
            const folder = join(POSTS_DIR, slug);
            if (existsSync(flat) || existsSync(folder)) {
              sendJson(res, 409, { error: `文章 ${slug} 已存在` });
              return;
            }

            const content = serializePost(fm, body, extra);
            writeFileSync(flat, content, { encoding: 'utf8', flag: 'wx' });
            sendJson(res, 201, {
              slug,
              filePath: relative(ROOT, flat),
              isDir: false,
              frontmatter: fm,
              extraFrontmatter: extra,
              body,
              savedAt: new Date().toISOString(),
            });
            return;
          }

          if (pathname.startsWith('/__studio/api/posts/')) {
            const rawSlug = pathname.slice('/__studio/api/posts/'.length);
            let slug;
            try {
              slug = decodeURIComponent(rawSlug);
            } catch {
              sendJson(res, 400, { error: '非法的 slug' });
              return;
            }

            if (!SLUG_RE.test(slug)) {
              sendJson(res, 400, { error: 'slug 只能包含小写字母、数字和连字符' });
              return;
            }

            const resolved = resolvePostFile(slug);
            if (!resolved) {
              sendJson(res, 404, { error: `未找到文章：${slug}` });
              return;
            }

            if (method === 'GET') {
              const raw = readFileSync(resolved.filePath, 'utf8');
              const parsed = parseFrontmatter(raw);
              sendJson(res, 200, {
                slug,
                filePath: relative(ROOT, resolved.filePath),
                isDir: resolved.isDir,
                frontmatter: parsed.frontmatter,
                extraFrontmatter: parsed.extraFrontmatter,
                body: parsed.body,
              });
              return;
            }

            if (method === 'PUT') {
              const payload = await readJsonBody(req);
              const fm = normalizeFrontmatter(payload.frontmatter ?? {});
              const body = String(payload.body ?? '');

              const { errors } = validatePostInput(fm, { slug, checkSlug: false });
              if (errors.length > 0) {
                sendJson(res, 400, { error: errors[0], errors });
                return;
              }

              const existingRaw = readFileSync(resolved.filePath, 'utf8');
              const existingParsed = parseFrontmatter(existingRaw);
              const extra =
                payload.extraFrontmatter && typeof payload.extraFrontmatter === 'object'
                  ? { ...existingParsed.extraFrontmatter, ...payload.extraFrontmatter }
                  : existingParsed.extraFrontmatter;

              const content = serializePost(fm, body, extra);
              writeFileSync(resolved.filePath, content, 'utf8');
              sendJson(res, 200, {
                slug,
                filePath: relative(ROOT, resolved.filePath),
                isDir: resolved.isDir,
                savedAt: new Date().toISOString(),
              });
              return;
            }
          }

          if (method === 'POST' && pathname === '/__studio/api/render') {
            const payload = await readJsonBody(req);
            const fm = normalizeFrontmatter(payload.frontmatter ?? {});
            const body = String(payload.body ?? '');
            const slug = typeof payload.slug === 'string' ? payload.slug.trim() : '';
            const checkSlug = Boolean(payload.checkSlug);
            const extra = payload.extraFrontmatter && typeof payload.extraFrontmatter === 'object' ? payload.extraFrontmatter : {};

            const processor = await getMarkdownProcessor();
            const rendered = await processor.render(body);
            const words = wordCount(body);
            const photoCount = (body.match(/!\[/g)?.length ?? 0) + (extra.cover ? 1 : 0);
            const { errors, warnings } = validatePostInput(fm, { slug, checkSlug });

            sendJson(res, 200, {
              html: rendered.code,
              headings: rendered.metadata?.headings ?? [],
              words,
              readMinutes: readMinutes(words),
              photoCount,
              errors,
              warnings,
            });
            return;
          }

          sendJson(res, 404, { error: `未知接口：${method} ${pathname}` });
        } catch (err) {
          const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
          sendJson(res, status, { error: err?.message || '服务端错误' });
        }
      });
    },
  };
}
