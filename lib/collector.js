import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import os from 'node:os';
import path from 'node:path';

const IMAGE_EXT = /\.(png|jpe?g|gif|bmp|webp)$/i;
const MEDIA_EXT = /\.(png|jpe?g|gif|bmp|webp|mp3|wav|m4a|aac|ogg|flac|mp4)$/i;
const MAX_LOCAL_BYTES = 80 * 1024 * 1024;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const IMAGE_MIME_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
};

export function findBrowserExecutable() {
  const fromEnv = [process.env.SHOT_BROWSER_PATH, process.env.CHROME_PATH, process.env.EDGE_PATH].filter(Boolean);
  const candidates = process.platform === 'win32'
    ? [
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
      ]
    : process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
        ]
      : [
          '/usr/bin/google-chrome',
          '/usr/bin/google-chrome-stable',
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
          '/usr/bin/microsoft-edge',
        ];
  for (const candidate of [...fromEnv, ...candidates]) {
    try {
      if (candidate && existsSync(candidate)) return candidate;
    } catch {
      // Ignore unreadable candidate paths.
    }
  }
  return '';
}

function mimeOf(file) {
  const ext = path.extname(file).toLowerCase();
  const map = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
    '.bmp': 'image/bmp', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
    '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.mp4': 'video/mp4',
  };
  return map[ext] || 'application/octet-stream';
}

function safeName(name) {
  return String(name ?? 'asset').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 140) || 'asset';
}

export async function collectLocal({ dir, max = 30 }) {
  if (!dir || typeof dir !== 'string') {
    const error = new Error('缺少要扫描的目录。');
    error.code = 'missing-dir';
    throw error;
  }
  const stat = await fs.stat(dir);
  if (!stat.isDirectory()) {
    const error = new Error('路径不是目录。');
    error.code = 'not-directory';
    throw error;
  }
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || !MEDIA_EXT.test(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const info = await fs.stat(full);
    if (info.size > MAX_LOCAL_BYTES) continue;
    files.push({
      name: entry.name,
      path: full,
      source: '本地扫描',
      sourceUrl: '',
      license: 'unknown',
      mime: mimeOf(entry.name),
      bytes: info.size,
      createdAt: new Date().toISOString(),
      usedInScenes: [],
    });
    if (files.length >= max) break;
  }
  files.sort((a, b) => (a.name < b.name ? -1 : 1));
  return files;
}

function decodeHtml(value) {
  return String(value ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Math.min(0x10ffff, parseInt(hex, 16) || 32)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Math.min(0x10ffff, Number(num) || 32)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .trim();
}

export function normalizeWebUrl(input) {
  let text = String(input ?? '').trim();
  if (!text) return '';
  const direct = text.match(/https?:\/\/[^\s<>"'，。；、！？：）)\]】》]+/i);
  const www = direct ? null : text.match(/www\.[^\s<>"'，。；、！？：）)\]】》]+/i);
  const bare = direct || www ? null : text.match(/(?:^|[\s：:=])((?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/[^\s<>"'，。；、！？：）)\]】》]*)?)/i);
  if (direct) text = direct[0];
  else if (www) text = www[0];
  else if (bare?.[1]) text = bare[1];
  text = text.replace(/[，。；、！？：）)\]】》>]+$/g, '').replace(/[.,;:!?]+$/g, '');
  if (!text) return '';
  if (text.startsWith('//')) text = `https:${text}`;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`;
  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.toString();
  } catch {
    return '';
  }
}

function extractAttr(tag, name) {
  const pattern = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = pattern.exec(tag);
  return match ? decodeHtml(match[1] ?? match[2] ?? match[3] ?? '') : '';
}

function pickFromSrcset(value) {
  let best = '';
  let bestScore = -1;
  for (const item of String(value ?? '').split(',')) {
    const bits = item.trim().split(/\s+/);
    if (!bits[0]) continue;
    const descriptor = bits[1] || '';
    let score = 1000;
    if (/^\d+w$/i.test(descriptor)) score = parseInt(descriptor, 10);
    else if (/^[\d.]+x$/i.test(descriptor)) score = parseFloat(descriptor) * 100000;
    if (score > bestScore) {
      bestScore = score;
      best = bits[0];
    }
  }
  return best;
}

function extractImageCandidates(html, baseUrl) {
  const candidates = [];
  const seen = new Map();
  const add = (raw, kind = 'image') => {
    const value = decodeHtml(String(raw ?? '').trim()).replace(/^['"]|['"]$/g, '');
    if (!value || /^(data:|blob:|javascript:|#)/i.test(value)) return;
    try {
      const absolute = new URL(value, baseUrl).toString();
      if (!/^https?:\/\//i.test(absolute)) return;
      if (seen.has(absolute)) {
        const existing = seen.get(absolute);
        if (kind === 'og') existing.kind = 'og';
        return;
      }
      const item = { url: absolute, kind };
      seen.set(absolute, item);
      candidates.push(item);
    } catch {
      // Ignore malformed image URLs and continue scanning.
    }
  };
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = (extractAttr(tag, 'property') || extractAttr(tag, 'name')).toLowerCase();
    if (['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'].includes(key)) {
      add(extractAttr(tag, 'content'), 'og');
    }
  }
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = extractAttr(tag, 'rel').toLowerCase();
    if (rel === 'image_src') add(extractAttr(tag, 'href'), 'og');
  }
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    const srcset = extractAttr(tag, 'srcset') || extractAttr(tag, 'data-srcset');
    const lazy = extractAttr(tag, 'data-src') || extractAttr(tag, 'data-original') || extractAttr(tag, 'data-lazy-src') || extractAttr(tag, 'data-url');
    const src = extractAttr(tag, 'src');
    add((srcset && pickFromSrcset(srcset)) || lazy || src, 'image');
    if (lazy && src && lazy !== src) add(src, 'image');
  }
  for (const match of html.matchAll(/background(?:-image)?\s*:\s*url\(([^)]+)\)/gi)) {
    add(match[1].replace(/^['"]|['"]$/g, ''), 'image');
  }
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = extractAttr(tag, 'rel').toLowerCase();
    const as = extractAttr(tag, 'as').toLowerCase();
    if (rel === 'preload' && as === 'image') add(extractAttr(tag, 'href'), 'preload');
  }
  return candidates;
}

export function scoreCollectedFile(file, kind = 'image') {
  const width = Number(file?.width) || 0;
  const height = Number(file?.height) || 0;
  const bytes = Number(file?.bytes) || 0;
  const pixels = width * height;
  let score = 0;
  if (kind === 'og' || kind === 'direct') score += 35;
  else if (kind === 'image') score += 18;
  else if (kind === 'preload') score += 12;
  else if (kind === 'screenshot') score += 8;
  else score += 10;
  if (pixels >= 1_500_000) score += 30;
  else if (pixels >= 600_000) score += 24;
  else if (pixels >= 250_000) score += 16;
  else if (pixels >= 90_000) score += 8;
  else score += 2;
  if (bytes >= 250_000) score += 14;
  else if (bytes >= 80_000) score += 10;
  else if (bytes >= 25_000) score += 6;
  else score += 2;
  if (width && height) {
    const ratio = width / height;
    if (ratio >= 0.6 && ratio <= 2.2) score += 8;
    else if (ratio >= 0.35 && ratio <= 3.2) score += 3;
  }
  return score;
}

function guessImageSize(buffer) {
  if (buffer.length >= 24 && buffer[0] === 0x89 && buffer.toString('ascii', 1, 4) === 'PNG') {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  if (buffer.length >= 10 && buffer.toString('ascii', 0, 3) === 'GIF') {
    return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
  }
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      if (marker === 0xda) break;
      const length = buffer.readUInt16BE(offset + 2);
      if (length < 2) break;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        if (offset + 9 <= buffer.length) {
          return { width: buffer.readUInt16BE(offset + 7), height: buffer.readUInt16BE(offset + 5) };
        }
        break;
      }
      offset += 2 + length;
    }
  }
  if (buffer.length >= 30 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buffer.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
    if (chunk === 'VP8 ') return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = buffer.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

function extensionFor(contentType, url) {
  if (IMAGE_MIME_EXT[contentType]) return IMAGE_MIME_EXT[contentType];
  const ext = (new URL(url).pathname.split('.').pop() || '').toLowerCase();
  return IMAGE_EXT.test(`.${ext}`) ? ext : 'png';
}

function webFileName(pageUrl, index, ext) {
  let host = 'page';
  try {
    host = new URL(pageUrl).hostname.replace(/^www\./i, '').replace(/[^a-z0-9.-]/gi, '').slice(0, 32) || 'page';
  } catch {
    // Keep fallback name.
  }
  return safeName(`web-${host}-${Date.now().toString(36)}-${index}.${ext}`);
}

function acceptableImage(contentType, buffer, maxBytes) {
  if (!IMAGE_MIME_EXT[contentType]) return false;
  if (!buffer.length || buffer.length > maxBytes || buffer.length < 8000) return false;
  const size = guessImageSize(buffer);
  if (size) {
    if (Math.max(size.width, size.height) < 220 || Math.min(size.width, size.height) < 60) return false;
    if (size.width * size.height < 30000) return false;
  }
  return true;
}

const CERT_ERROR_CODES = new Set([
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'CERT_HAS_EXPIRED',
  'CERT_UNTRUSTED',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'HOSTNAME_MISMATCH',
]);

function isCertError(error) {
  let current = error;
  for (let depth = 0; current && depth < 5; depth += 1) {
    const code = String(current.code ?? '');
    if (CERT_ERROR_CODES.has(code) || code.startsWith('ERR_TLS_') || code.includes('CERT')) return true;
    current = current.cause;
  }
  return false;
}

function normalizeContentType(value) {
  return String(value ?? '').split(';')[0].trim().toLowerCase();
}

function requestWithInsecureTls(targetUrl, { headers = {}, timeoutMs = 15000, maxBytes = 32 * 1024 * 1024, redirects = 6 } = {}) {
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = new URL(targetUrl);
    } catch (error) {
      reject(error);
      return;
    }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      reject(Object.assign(new Error('不支持的链接协议。'), { code: 'bad-url' }));
      return;
    }
    const lib = target.protocol === 'https:' ? https : http;
    const requestHeaders = { ...headers };
    if (!Object.keys(requestHeaders).some((key) => key.toLowerCase() === 'accept-encoding')) {
      requestHeaders['accept-encoding'] = 'gzip, deflate, br';
    }
    let settled = false;
    const done = (error, value) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(value);
    };
    const req = lib.get(
      target,
      { rejectUnauthorized: false, headers: requestHeaders },
      (res) => {
        const status = res.statusCode || 0;
        const location = res.headers.location;
        if ([301, 302, 303, 307, 308].includes(status) && location) {
          res.resume();
          if (redirects <= 0) {
            done(Object.assign(new Error('网页重定向次数过多。'), { code: 'too-many-redirects' }));
            return;
          }
          let nextUrl;
          try {
            nextUrl = new URL(location, target).toString();
          } catch (error) {
            done(error);
            return;
          }
          requestWithInsecureTls(nextUrl, { headers, timeoutMs, maxBytes, redirects: redirects - 1 }).then(
            (value) => done(null, value),
            (error) => done(error),
          );
          return;
        }
        const encoding = String(res.headers['content-encoding'] || '').toLowerCase();
        let stream = res;
        if (encoding === 'gzip') stream = res.pipe(zlib.createGunzip());
        else if (encoding === 'deflate') stream = res.pipe(zlib.createUnzip());
        else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());
        const chunks = [];
        let total = 0;
        stream.on('data', (chunk) => {
          total += chunk.length;
          if (total > maxBytes) {
            res.destroy();
            done(Object.assign(new Error('页面或文件超过大小限制。'), { code: 'response-too-large' }));
            return;
          }
          chunks.push(chunk);
        });
        stream.on('end', () => {
          const buffer = Buffer.concat(chunks);
          done(null, {
            ok: status >= 200 && status < 300,
            status,
            url: target.toString(),
            contentType: normalizeContentType(res.headers['content-type']),
            buffer,
          });
        });
        stream.on('error', (error) => done(error));
      },
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy(Object.assign(new Error('请求超时。'), { code: 'timeout' }));
    });
    req.on('error', (error) => done(error));
  });
}

async function fetchResource(url, { headers = {}, timeoutMs = 15000, maxBytes = 32 * 1024 * 1024 } = {}) {
  try {
    const response = await fetch(url, { redirect: 'follow', headers, signal: AbortSignal.timeout(timeoutMs) });
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > maxBytes) {
      const error = new Error('页面或文件超过大小限制。');
      error.code = 'response-too-large';
      throw error;
    }
    return {
      ok: response.ok,
      status: response.status,
      url: response.url || url,
      contentType: normalizeContentType(response.headers.get('content-type')),
      buffer,
    };
  } catch (error) {
    if (!isCertError(error)) throw error;
    return requestWithInsecureTls(url, { headers, timeoutMs, maxBytes });
  }
}

async function dumpRenderedDom(pageUrl, timeoutMs = 25000) {
  const browser = findBrowserExecutable();
  if (!browser) return '';
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-edu-video-dom-'));
  try {
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--mute-audio',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-sync',
      '--disable-dev-shm-usage',
      `--user-data-dir=${profileDir}`,
      '--window-size=1440,2400',
      '--virtual-time-budget=5000',
      '--dump-dom',
      pageUrl,
    ];
    return await new Promise((resolve) => {
      const child = spawn(browser, args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
      const chunks = [];
      let total = 0;
      let settled = false;
      let timer = null;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(value);
      };
      timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // Ignore kill failures.
        }
        finish('');
      }, timeoutMs);
      child.stdout.on('data', (chunk) => {
        if (total >= 4 * 1024 * 1024) return;
        chunks.push(chunk);
        total += chunk.length;
      });
      child.once('error', () => finish(''));
      child.once('close', (code) => {
        if (code !== 0) {
          finish('');
          return;
        }
        finish(Buffer.concat(chunks).toString('utf8').slice(0, 4 * 1024 * 1024));
      });
    });
  } finally {
    await fs.rm(profileDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function downloadImage(url, maxBytes) {
  const response = await fetchResource(url, {
    headers: { 'user-agent': USER_AGENT, accept: 'image/webp,image/png,image/jpeg,image/gif,image/bmp,*/*;q=0.8' },
    timeoutMs: 15000,
    maxBytes,
  });
  if (!response.ok) return null;
  const contentType = response.contentType;
  const buffer = response.buffer;
  if (!acceptableImage(contentType, buffer, maxBytes)) return null;
  return { buffer, contentType, size: guessImageSize(buffer) };
}

function toAssetFile({ buffer, contentType, url, pageUrl, name, source }) {
  const size = guessImageSize(buffer);
  return {
    name,
    path: '',
    source,
    sourceUrl: url,
    sourcePage: pageUrl,
    license: 'needs-review',
    mime: contentType,
    bytes: buffer.length,
    width: size?.width ?? 0,
    height: size?.height ?? 0,
    createdAt: new Date().toISOString(),
    usedInScenes: [],
  };
}

export async function collectUrl({ url, assetDir, maxBytes = 30 * 1024 * 1024, maxImages = 8 }) {
  const pageUrl = normalizeWebUrl(url);
  if (!pageUrl) {
    const error = new Error('没有识别到网页链接。请粘贴商品页、官网或文章链接，例如 example.com/product。');
    error.code = 'bad-url';
    throw error;
  }
  const pageHeaders = {
    'user-agent': USER_AGENT,
    accept: 'text/html,application/xhtml+xml,image/avif,image/webp,image/png,image/*;q=0.8,*/*;q=0.7',
  };
  let page = null;
  let pageError = null;
  try {
    page = await fetchResource(pageUrl, { headers: pageHeaders, timeoutMs: 20000, maxBytes });
  } catch (error) {
    pageError = error;
  }
  await fs.mkdir(assetDir, { recursive: true });

  if (page?.ok && page.contentType.startsWith('image/')) {
    if (!IMAGE_MIME_EXT[page.contentType]) {
      const error = new Error('这个图片格式暂不支持，请换用 PNG / JPG / WebP，或直接上传截图。');
      error.code = 'unsupported-image';
      throw error;
    }
    const buffer = page.buffer;
    if (buffer.length > maxBytes) {
      const error = new Error('图片超过大小限制。');
      error.code = 'image-too-large';
      throw error;
    }
    const finalUrl = page.url || pageUrl;
    const ext = extensionFor(page.contentType, finalUrl);
    const name = webFileName(finalUrl, 1, ext);
    const file = toAssetFile({ buffer, contentType: page.contentType, url: finalUrl, pageUrl: finalUrl, name, source: '图片直链' });
    file.kind = 'direct';
    file.score = scoreCollectedFile(file, 'direct');
    file.path = path.join(assetDir, name);
    await fs.writeFile(file.path, buffer);
    return [file];
  }

  const finalUrl = page?.ok ? page.url || pageUrl : pageUrl;
  const html = page?.ok ? page.buffer.toString('utf8').slice(0, 2_000_000) : '';
  let candidates = html ? extractImageCandidates(html, finalUrl) : [];
  if (!candidates.length) {
    const rendered = await dumpRenderedDom(pageUrl).catch(() => '');
    if (rendered) candidates = extractImageCandidates(rendered, finalUrl);
  }
  if (!candidates.length) {
    if (!page?.ok) {
      const detail = pageError?.message || (page ? `HTTP ${page.status}` : '网络错误');
      const error = new Error(`网页暂时无法访问（${detail}），请检查链接或稍后重试。`);
      error.code = 'fetch-failed';
      throw error;
    }
    const error = new Error('页面里没有找到可抓取的图片，可以直接上传截图，或换一个商品页 / 官网链接。');
    error.code = 'image-not-found';
    throw error;
  }
  const files = [];
  const startedAt = Date.now();
  const batchSize = 4;
  for (let index = 0; index < candidates.length && files.length < maxImages && Date.now() - startedAt < 25000; index += batchSize) {
    const batch = candidates.slice(index, index + batchSize);
    const downloaded = await Promise.all(batch.map((candidate) => downloadImage(candidate.url, maxBytes).catch(() => null)));
    for (let offset = 0; offset < batch.length && files.length < maxImages; offset += 1) {
      const candidate = batch[offset];
      const imageUrl = candidate.url;
      const item = downloaded[offset];
      if (!item) continue;
      try {
        const ext = extensionFor(item.contentType, imageUrl);
        const name = webFileName(finalUrl, files.length + 1, ext);
        const file = toAssetFile({
          buffer: item.buffer,
          contentType: item.contentType,
          url: imageUrl,
          pageUrl: finalUrl,
          name,
          source: '网页自动抓图',
        });
        file.kind = candidate.kind;
        file.score = scoreCollectedFile(file, candidate.kind);
        file.path = path.join(assetDir, name);
        await fs.writeFile(file.path, item.buffer);
        files.push(file);
      } catch {
        // Skip a file that could not be written and continue.
      }
    }
  }
  if (!files.length) {
    const error = new Error('页面里的图片无法下载或尺寸太小，可以直接上传截图，或换一个商品页。');
    error.code = 'image-fetch-failed';
    throw error;
  }
  files.sort((a, b) => (b.score || 0) - (a.score || 0));
  return files;
}

function runBrowserScreenshot(browser, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(browser, args, { stdio: 'ignore', windowsHide: true });
    let settled = false;
    let timer = null;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // Ignore kill failures.
      }
      finish(Object.assign(new Error('浏览器截图超时，请稍后重试。'), { code: 'screenshot-timeout' }));
    }, timeoutMs);
    child.once('error', (error) => {
      finish(Object.assign(new Error(`无法启动本机浏览器：${error.message}`), { code: 'browser-launch-failed' }));
    });
    child.once('close', (code) => {
      if (code === 0) finish();
      else finish(Object.assign(new Error(`浏览器截图失败（退出码 ${code ?? 'unknown'}）。`), { code: 'screenshot-failed' }));
    });
  });
}

export async function captureUrlScreenshot({ url, assetDir, width = 1440, height = 1800, timeoutMs = 30000 } = {}) {
  const pageUrl = normalizeWebUrl(url);
  if (!pageUrl) {
    const error = new Error('没有识别到网页链接。请粘贴商品页、官网或文章链接，例如 example.com/product。');
    error.code = 'bad-url';
    throw error;
  }
  const browser = findBrowserExecutable();
  if (!browser) {
    const error = new Error('本机没有找到 Chrome 或 Edge，无法自动截取网页。');
    error.code = 'browser-not-found';
    throw error;
  }
  const shotWidth = Math.max(640, Math.min(2560, Math.round(Number(width) || 1440)));
  const shotHeight = Math.max(640, Math.min(3200, Math.round(Number(height) || 1800)));
  await fs.mkdir(assetDir, { recursive: true });
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-edu-video-browser-'));
  const name = webFileName(pageUrl, 'page', 'png');
  const full = path.join(assetDir, name);
  try {
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--mute-audio',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-sync',
      '--disable-dev-shm-usage',
      `--user-data-dir=${profileDir}`,
      `--window-size=${shotWidth},${shotHeight}`,
      '--force-device-scale-factor=1',
      '--virtual-time-budget=5000',
      '--run-all-compositor-stages-before-draw',
      `--screenshot=${full}`,
      pageUrl,
    ];
    await runBrowserScreenshot(browser, args, Math.max(5000, Number(timeoutMs) || 30000));
    const stat = await fs.stat(full).catch(() => null);
    if (!stat || !stat.isFile() || stat.size < 3000) {
      const error = new Error('浏览器没有生成有效截图。');
      error.code = 'screenshot-empty';
      throw error;
    }
    const buffer = await fs.readFile(full);
    const size = guessImageSize(buffer);
    const file = {
      name,
      path: full,
      source: '网页截图',
      sourceUrl: pageUrl,
      sourcePage: pageUrl,
      license: 'needs-review',
      mime: 'image/png',
      bytes: stat.size,
      width: size?.width ?? shotWidth,
      height: size?.height ?? shotHeight,
      createdAt: new Date().toISOString(),
      usedInScenes: [],
    };
    file.kind = 'screenshot';
    file.score = scoreCollectedFile(file, 'screenshot');
    return file;
  } catch (error) {
    await fs.rm(full, { force: true }).catch(() => {});
    throw error;
  } finally {
    await fs.rm(profileDir, { recursive: true, force: true }).catch(() => {});
  }
}
