import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../lib/store.js';
import { ShotService } from '../lib/service.js';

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

async function makeService() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'edu-shot-test-'));
  const store = new Store({ dataRoot: root });
  const service = new ShotService({ store, dataRoot: root });
  await service.init();
  return { root, service };
}

test('service refuses to open paths outside the data root', async () => {
  const { service } = await makeService();
  await assert.rejects(
    () => service.openpath({ path: path.parse(process.cwd()).root }),
    (error) => error.code === 'path-forbidden',
  );
});

test('service creates, drafts, checks, plans and exports a project', async () => {
  const { root, service } = await makeService();
  try {
    const created = await service.create({
      name: '三尺讲台招生片',
      brief: {
        productName: '三尺讲台',
        audience: '高校教师',
        goal: '招生转化',
        features: ['离线备课', '课程包迁移', '备课模式'],
        proof: 'README.md',
      },
    });
    const project = created.project;
    assert.equal(project.revision, 1);

    const draft = await service.draft({ projectId: project.id, baseRevision: project.revision });
    assert.equal(draft.project.strategies.length, 5);
    assert.equal(draft.project.scenes.length, 5);

    const qc = await service.qc({ projectId: project.id, baseRevision: draft.project.revision });
    assert.equal(qc.qc.ok, true);

    const plan = await service.renderplan({ projectId: project.id, baseRevision: qc.project.revision, ratio: '16:9' });
    assert.equal(plan.plan.canvas.width, 1920);
    const srt = await fs.readFile(path.join(plan.dir, 'subtitles.srt'), 'utf8');
    assert.ok(srt.includes('00:00:05,000'));

    const exported = await service.export({ projectId: project.id, baseRevision: plan.project.revision });
    const manifest = JSON.parse(await fs.readFile(path.join(exported.dir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.schema, 'edu-shot-export/v1');
    const copy = await fs.readFile(path.join(exported.dir, 'copy.md'), 'utf8');
    assert.ok(copy.includes('标题候选'));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('service enforces baseRevision', async () => {
  const { root, service } = await makeService();
  try {
    const created = await service.create({ name: 'demo' });
    await assert.rejects(
      () => service.update({ projectId: created.project.id, baseRevision: 99, patch: { name: 'wrong' } }),
      (error) => error.code === 'revision-conflict',
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('service supports delete action through runShotAction', async () => {
  const { root, service } = await makeService();
  try {
    const created = await service.create({ name: 'demo' });
    const { runShotAction } = await import('../lib/actions.js');
    const result = await runShotAction(service, 'delete', { projectId: created.project.id });
    assert.equal(result.ok, true);
    assert.equal(result.data.deleted, true);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('service previews image assets as data urls', async () => {
  const { root, service } = await makeService();
  try {
    const created = await service.create({ name: 'preview' });
    const imported = await service.assetsimport({
      projectId: created.project.id,
      baseRevision: created.project.revision,
      files: [{ name: 'cover.png', base64: Buffer.from('png').toString('base64'), mime: 'image/png' }],
    });
    const preview = await service.assetpreview({
      projectId: created.project.id,
      assetId: imported.project.assets[0].id,
    });
    assert.equal(preview.mime, 'image/png');
    assert.equal(preview.dataUrl, `data:image/png;base64,${Buffer.from('png').toString('base64')}`);
    const { runShotAction } = await import('../lib/actions.js');
    const actionResult = await runShotAction(service, 'assetpreview', {
      projectId: created.project.id,
      assetId: imported.project.assets[0].id,
    });
    assert.equal(actionResult.ok, true);
    assert.equal(actionResult.data.dataUrl, preview.dataUrl);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('service supports assetsdelete action through runShotAction', async () => {
  const { root, service } = await makeService();
  try {
    const created = await service.create({ name: 'assets-action' });
    const imported = await service.assetsimport({
      projectId: created.project.id,
      baseRevision: created.project.revision,
      files: [{ name: 'cover.png', base64: Buffer.from('png').toString('base64') }],
    });
    const { runShotAction } = await import('../lib/actions.js');
    const result = await runShotAction(service, 'assetsdelete', {
      projectId: created.project.id,
      baseRevision: imported.project.revision,
      assetId: imported.project.assets[0].id,
    });
    assert.equal(result.ok, true);
    assert.equal(result.data.deleted, true);
    assert.equal(result.data.project.assets.length, 0);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('service merges brand kit and scans local assets', async () => {
  const { root, service } = await makeService();
  try {
    const created = await service.create({ name: 'brand' });
    const updated = await service.update({
      projectId: created.project.id,
      baseRevision: created.project.revision,
      patch: { brandKit: { primaryColor: '#111111', cta: '立即试用', fontFamily: 'SimHei', titleFontSize: 72, subtitleFontSize: 36 } },
    });
    assert.equal(updated.project.brandKit.primaryColor, '#111111');
    assert.equal(updated.project.brandKit.cta, '立即试用');
    assert.equal(updated.project.brandKit.outro, '短视频工坊');
    assert.equal(updated.project.brandKit.fontFamily, 'SimHei');
    assert.equal(updated.project.brandKit.titleFontSize, 72);
    assert.equal(updated.project.brandKit.subtitleFontSize, 36);

    const dir = path.join(root, 'source-images');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'cover.png'), Buffer.from('png'), 'utf8');
    await fs.writeFile(path.join(dir, 'notes.txt'), 'ignore', 'utf8');
    const scanned = await service.collectlocal({
      projectId: created.project.id,
      baseRevision: updated.project.revision,
      dir,
    });
    assert.equal(scanned.imported.length, 1);
    assert.equal(scanned.imported[0].name, 'cover.png');
    assert.equal(scanned.project.assets.length, 1);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('service imports local assets as base64', async () => {
  const { root, service } = await makeService();
  try {
    const created = await service.create({ name: 'assets' });
    const result = await service.assetsimport({
      projectId: created.project.id,
      baseRevision: created.project.revision,
      files: [{ name: 'cover.png', base64: Buffer.from('png').toString('base64'), mime: 'image/png' }],
    });
    assert.equal(result.imported.length, 1);
    assert.equal(result.project.assets.length, 1);
    const bytes = await fs.readFile(result.project.assets[0].path);
    assert.equal(bytes.toString(), 'png');

    const withRef = await service.update({
      projectId: created.project.id,
      baseRevision: result.project.revision,
      patch: {
        scenes: [{ id: 'sc-1', title: '开场', sourceRefs: [result.project.assets[0].id] }],
        brandKit: { logo: result.project.assets[0].path },
      },
    });
    const deleted = await service.assetsdelete({
      projectId: created.project.id,
      baseRevision: withRef.project.revision,
      assetId: result.project.assets[0].id,
    });
    assert.equal(deleted.deleted, true);
    assert.equal(deleted.fileRemoved, true);
    assert.equal(deleted.project.assets.length, 0);
    assert.deepEqual(deleted.project.scenes[0].sourceRefs, []);
    assert.equal(deleted.project.brandKit.logo, '');
    await assert.rejects(() => fs.access(result.project.assets[0].path));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('service stages url image candidates, previews them and imports only selected images', async () => {
  const wide = fakePng(1600, 900);
  const square = fakePng(800, 800);
  const server = await withServer((req, res) => {
    if (req.url === '/page') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><meta property="og:image" content="/img/wide.png"></head><body><img src="/img/square.png"></body></html>');
      return;
    }
    if (req.url === '/img/wide.png') {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(wide);
      return;
    }
    if (req.url === '/img/square.png') {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(square);
      return;
    }
    res.writeHead(404);
    res.end('missing');
  });
  const { root, service } = await makeService();
  try {
    const created = await service.create({ name: 'candidates' });
    const { runShotAction } = await import('../lib/actions.js');
    const previewAction = await runShotAction(service, 'collectpreview', {
      projectId: created.project.id,
      url: `${server.base}/page`,
      screenshot: false,
    });
    assert.equal(previewAction.ok, true);
    const batch = previewAction.data.batch;
    assert.equal(batch.candidates.length, 2);
    assert.equal(batch.candidates[0].kind, 'og');
    assert.equal(batch.candidates[0].kindLabel, '页面主图');
    assert.equal(batch.candidates[0].recommended, true);
    assert.ok(batch.candidates[0].score >= batch.candidates[1].score);
    assert.equal((await service.list()).projects[0].assets, 0);

    const candidatePreview = await runShotAction(service, 'collectcandidatepreview', {
      projectId: created.project.id,
      batchId: batch.id,
      candidateId: batch.candidates[0].id,
    });
    assert.equal(candidatePreview.ok, true);
    assert.ok(candidatePreview.data.dataUrl.startsWith('data:image/png;base64,'));

    const chosen = batch.candidates[0];
    const committed = await runShotAction(service, 'collectcommit', {
      projectId: created.project.id,
      baseRevision: created.project.revision,
      batchId: batch.id,
      ids: [chosen.id],
    });
    assert.equal(committed.ok, true);
    assert.equal(committed.data.imported.length, 1);
    assert.equal(committed.data.project.assets.length, 1);
    assert.equal(committed.data.project.assets[0].sourceUrl, `${server.base}/img/wide.png`);
    assert.equal(committed.data.project.assets[0].kind, undefined);
    assert.ok((await fs.stat(committed.data.project.assets[0].path)).size > 8000);

    await assert.rejects(
      () => service.collectcommit({
        projectId: created.project.id,
        baseRevision: committed.data.project.revision,
        batchId: batch.id,
        ids: [chosen.id],
      }),
      (error) => error.code === 'batch-not-found',
    );

    const again = await runShotAction(service, 'collectpreview', {
      projectId: created.project.id,
      url: `${server.base}/page`,
      screenshot: false,
    });
    assert.equal(again.ok, true);
    assert.equal(again.data.batch.candidates.length, 1);
    assert.equal(again.data.batch.skipped, 1);
    const discarded = await runShotAction(service, 'collectdiscard', { batchId: again.data.batch.id });
    assert.equal(discarded.ok, true);
    assert.equal(discarded.data.discarded, true);
    await assert.rejects(
      () => service.collectcandidatepreview({ batchId: again.data.batch.id, candidateId: 'p1' }),
      (error) => error.code === 'batch-not-found',
    );
  } finally {
    await server.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('service exposes pipeline progress and ignores stale run ids', async () => {
  const { root, service } = await makeService();
  try {
    const { runShotAction } = await import('../lib/actions.js');
    const created = await service.create({ name: '进度测试', format: '9:16' });
    const empty = await runShotAction(service, 'pipelineprogress', { projectId: created.project.id });
    assert.equal(empty.ok, true);
    assert.equal(empty.data.progress, null);

    await fs.mkdir(path.join(root, 'cache'), { recursive: true });
    await fs.writeFile(
      path.join(root, 'cache', `pipeline-${created.project.id}.json`),
      JSON.stringify({ runId: 'run-a', running: true, stage: 'render', percent: 52, label: 'MP4 编码 · 分镜 2/5' }),
      'utf8',
    );
    const active = await runShotAction(service, 'pipelineprogress', { projectId: created.project.id, runId: 'run-a' });
    assert.equal(active.ok, true);
    assert.equal(active.data.progress.percent, 52);
    assert.equal(active.data.progress.label, 'MP4 编码 · 分镜 2/5');

    const stale = await runShotAction(service, 'pipelineprogress', { projectId: created.project.id, runId: 'run-b' });
    assert.equal(stale.ok, true);
    assert.equal(stale.data.progress, null);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
