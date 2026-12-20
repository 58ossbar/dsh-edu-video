import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { captureUrlScreenshot, collectUrl, findBrowserExecutable, normalizeWebUrl } from '../lib/collector.js';

function fakePng(width, height, padding = 9000) {
  const buffer = Buffer.alloc(24 + padding);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  return buffer;
}

async function withServer(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    base: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('normalizeWebUrl accepts bare domains and pasted text with links', () => {
  assert.equal(normalizeWebUrl('example.com/product'), 'https://example.com/product');
  assert.equal(normalizeWebUrl('www.example.com/product'), 'https://www.example.com/product');
  assert.equal(normalizeWebUrl('产品链接：https://example.com/p/1，复制打开'), 'https://example.com/p/1');
  assert.equal(normalizeWebUrl('看看 example.com/a 这个页面'), 'https://example.com/a');
  assert.equal(normalizeWebUrl('file:///C:/secret.txt'), '');
  assert.equal(normalizeWebUrl(''), '');
});

test('collectUrl grabs multiple page images, resolves lazy sources and skips tiny images', async () => {
  const big = fakePng(800, 600);
  const server = await withServer((req, res) => {
    if (req.url === '/page') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head>
        <meta content="/img/og.png" property="og:image">
      </head><body>
        <img src="/img/a.png">
        <img src="/img/a.png">
        <img src="/img/small.png">
        <img data-src="/img/lazy.png">
      </body></html>`);
      return;
    }
    if (req.url === '/img/og.png' || req.url === '/img/a.png' || req.url === '/img/lazy.png') {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(big);
      return;
    }
    if (req.url === '/img/small.png') {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(fakePng(32, 32));
      return;
    }
    res.writeHead(404);
    res.end('missing');
  });
  const assetDir = await fs.mkdtemp(path.join(os.tmpdir(), 'edu-shot-url-'));
  try {
    const files = await collectUrl({ url: `${server.base}/page`, assetDir, maxImages: 8 });
    assert.equal(files.length, 3);
    assert.deepEqual(files.map((file) => file.sourceUrl), [
      `${server.base}/img/og.png`,
      `${server.base}/img/a.png`,
      `${server.base}/img/lazy.png`,
    ]);
    assert.equal(files[0].license, 'needs-review');
    assert.equal(files[0].width, 800);
    assert.equal(files[0].height, 600);
    for (const file of files) {
      const stat = await fs.stat(file.path);
      assert.ok(stat.size > 1000);
    }
  } finally {
    await server.close();
    await fs.rm(assetDir, { recursive: true, force: true });
  }
});

test('collectUrl returns a direct image link as one asset', async () => {
  const image = fakePng(640, 480);
  const server = await withServer((req, res) => {
    res.writeHead(200, { 'content-type': 'image/png' });
    res.end(image);
  });
  const assetDir = await fs.mkdtemp(path.join(os.tmpdir(), 'edu-shot-direct-'));
  try {
    const files = await collectUrl({ url: `${server.base}/banner.png`, assetDir });
    assert.equal(files.length, 1);
    assert.equal(files[0].source, '图片直链');
    assert.equal(files[0].sourceUrl, `${server.base}/banner.png`);
    assert.equal(files[0].mime, 'image/png');
  } finally {
    await server.close();
    await fs.rm(assetDir, { recursive: true, force: true });
  }
});

test('captureUrlScreenshot opens the page with a local browser and saves a png', async (t) => {
  if (!findBrowserExecutable()) {
    t.skip('本机没有 Chrome / Edge');
    return;
  }
  const server = await withServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><body style="margin:0;background:#0f172a;color:#fff;font:700 72px sans-serif;display:grid;place-items:center;height:100vh">自动抓图测试页面</body></html>');
  });
  const assetDir = await fs.mkdtemp(path.join(os.tmpdir(), 'edu-shot-shot-'));
  try {
    const file = await captureUrlScreenshot({ url: `${server.base}/`, assetDir, width: 800, height: 900 });
    assert.equal(file.source, '网页截图');
    assert.equal(file.mime, 'image/png');
    assert.ok(file.path.endsWith('.png'));
    assert.ok(file.width >= 640);
    assert.ok(file.height >= 640);
    const stat = await fs.stat(file.path);
    assert.ok(stat.size > 3000);
    const header = Buffer.alloc(24);
    const handle = await fs.open(file.path, 'r');
    await handle.read(header, 0, 24, 0);
    await handle.close();
    assert.equal(header.toString('ascii', 1, 4), 'PNG');
  } finally {
    await server.close();
    await fs.rm(assetDir, { recursive: true, force: true });
  }
});
