import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { StoreError, atomicWrite } from './store.js';
import {
  analyzeQuality,
  buildCopyMarkdown,
  buildRenderPlan,
  buildSourcesMarkdown,
  buildSubtitles,
  makeDraft,
  makeProject,
  mergeBrandKit,
  mergeBrief,
  normalizeCover,
  normalizeRenderFx,
  nowIso,
} from './model.js';
import { captureUrlScreenshot, collectLocal, collectUrl } from './collector.js';
import { CuaClient, cuaToolCall, findCuaServer, runCaptureScript } from './capture.js';
import { renderVideo, resolveFfmpeg } from './renderer.js';
import { VERIFIED_FFMPEG, composeAudio, concatVoiceFiles, generateTts } from './pipeline.js';
import { buildSha256Sums, verifyFilm } from './verify.js';

function pipelineProgressFile(dataRoot, projectId) {
  const safe = String(projectId ?? 'project').replace(/[^a-z0-9_-]/gi, '_');
  return path.join(dataRoot, 'cache', `pipeline-${safe}.json`);
}

function safeName(name) {
  return String(name ?? 'asset')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim()
    .slice(0, 120) || 'asset';
}

function uniqName(name, used) {
  let base = safeName(name);
  let candidate = base;
  let index = 1;
  while (used.has(candidate.toLowerCase())) {
    const dot = base.lastIndexOf('.');
    candidate = dot > 0 ? `${base.slice(0, dot)}-${index}${base.slice(dot)}` : `${base}-${index}`;
    index += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function isInside(dir, file) {
  const root = path.resolve(dir);
  const target = path.resolve(file);
  return target.startsWith(`${root}${path.sep}`);
}

function mimeFromPath(file) {
  const ext = path.extname(String(file ?? '')).toLowerCase();
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.webp': 'image/webp',
    '.mp4': 'video/mp4',
  };
  return map[ext] || '';
}

const COLLECT_KIND_LABELS = {
  og: '页面主图',
  direct: '图片直链',
  screenshot: '网页截图',
  image: '页面图片',
  preload: '页面图片',
};

function collectKindLabel(kind) {
  return COLLECT_KIND_LABELS[kind] || '页面图片';
}

const COLLECT_BATCH_ID = /^c-[a-z0-9-]+$/;

function collectBatchDir(store, batchId) {
  const id = String(batchId ?? '');
  if (!COLLECT_BATCH_ID.test(id)) {
    const error = new Error('抓图结果无效，请重新抓取。');
    error.code = 'bad-batch';
    throw error;
  }
  return path.join(store.dataRoot, 'cache', 'collect', id);
}

async function readCollectBatch(store, batchId) {
  const dir = collectBatchDir(store, batchId);
  try {
    const raw = await fs.readFile(path.join(dir, 'batch.json'), 'utf8');
    const batch = JSON.parse(raw);
    if (!batch || !Array.isArray(batch.candidates)) throw new Error('invalid batch');
    return { dir, batch };
  } catch {
    const error = new Error('抓图候选已过期或不存在，请重新抓取。');
    error.code = 'batch-not-found';
    throw error;
  }
}

async function cleanupOldCollectBatches(dataRoot) {
  const root = path.join(dataRoot, 'cache', 'collect');
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  await Promise.all(
    entries
      .filter((entry) => entry.isDirectory())
      .map(async (entry) => {
        const dir = path.join(root, entry.name);
        const stat = await fs.stat(dir).catch(() => null);
        if (!stat || stat.mtimeMs < cutoff) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      }),
  );
}

function publicCollectBatch(record) {
  return {
    id: record.id,
    url: record.url,
    createdAt: record.createdAt,
    skipped: record.skipped || 0,
    warnings: record.warnings || [],
    candidates: (record.candidates ?? []).map(({ fileName, ...candidate }) => candidate),
  };
}

async function gatherUrlFiles({ url, assetDir, maxImages, screenshot = true, screenshotWidth, screenshotHeight }) {
  const [imageResult, screenshotResult] = await Promise.allSettled([
    collectUrl({ url, assetDir, maxImages }),
    screenshot === false
      ? Promise.resolve(null)
      : captureUrlScreenshot({ url, assetDir, width: screenshotWidth, height: screenshotHeight }),
  ]);
  const files = [];
  const warnings = [];
  let imageError = null;
  if (imageResult.status === 'fulfilled') files.push(...imageResult.value);
  else {
    imageError = imageResult.reason;
    warnings.push(`页面图片未抓到：${imageError?.message || '网络错误'}`);
  }
  const shot = screenshotResult.status === 'fulfilled' ? screenshotResult.value : null;
  if (shot) files.push(shot);
  else if (screenshotResult.status === 'rejected' && screenshot !== false) {
    warnings.push(`网页截图失败：${screenshotResult.reason?.message || '未知错误'}`);
  }
  if (!files.length) {
    throw imageError || (screenshotResult.status === 'rejected' ? screenshotResult.reason : new Error('没有抓到可用图片。'));
  }
  return { files, warnings, screenshotCaptured: Boolean(shot) };
}

export class ShotService {
  constructor({ store, bundleDir, dataRoot, ffmpegPath } = {}) {
    if (!store) throw new Error('ShotService needs a store');
    this.store = store;
    this.bundleDir = bundleDir;
    this.dataRoot = dataRoot || store.dataRoot;
    this.ffmpegPath = String(ffmpegPath ?? '').trim();
  }

  async init() {
    return this.store.init();
  }

  async paths() {
    return {
      dataRoot: this.dataRoot,
      index: this.store.indexPath,
      projects: path.join(this.dataRoot, 'projects'),
      assets: path.join(this.dataRoot, 'assets'),
      exports: path.join(this.dataRoot, 'exports'),
      cache: path.join(this.dataRoot, 'cache'),
    };
  }

  async openpath(payload = {}) {
    const raw = String(payload.path ?? '').trim();
    if (!raw) throw Object.assign(new Error('missing path'), { code: 'bad-path' });
    const target = path.resolve(raw);
    const root = path.resolve(this.dataRoot);
    const lowerTarget = target.toLowerCase();
    const lowerRoot = root.toLowerCase();
    if (lowerTarget !== lowerRoot && !lowerTarget.startsWith(`${lowerRoot}${path.sep.toLowerCase()}`)) {
      throw Object.assign(new Error('path is outside the workbench data root'), { code: 'path-forbidden' });
    }
    await fs.access(target);
    if (process.platform === 'win32') {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', 'Start-Process -FilePath $env:SHOT_OPEN_PATH'], {
        stdio: 'ignore',
        windowsHide: true,
        env: { ...process.env, SHOT_OPEN_PATH: target },
      });
      await new Promise((resolve, reject) => {
        child.once('error', (error) => reject(Object.assign(new Error(`failed to open path: ${error.message}`), { code: 'open-failed' })));
        child.once('close', (code) => {
          if (code === 0) resolve();
          else reject(Object.assign(new Error(`failed to open path: powershell exited with code ${code ?? 'unknown'}`), { code: 'open-failed' }));
        });
      });
      return { path: target, opened: true };
    }
    const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
    const child = spawn(command, [target], { detached: true, stdio: 'ignore' });
    await new Promise((resolve, reject) => {
      child.once('error', (error) => reject(Object.assign(new Error(`failed to open path: ${error.message}`), { code: 'open-failed' })));
      child.once('spawn', resolve);
    });
    child.unref();
    return { path: target, opened: true };
  }

  async list() {
    const projects = await this.store.listProjects();
    return { projects };
  }

  async get(payload = {}) {
    const project = await this.store.readProject(payload.projectId);
    return { project };
  }

  async create(payload = {}) {
    const project = makeProject(payload);
    await this.store.writeProject(project, { expectedRevision: 0 });
    return { project };
  }

  async update(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const patch = payload.patch && typeof payload.patch === 'object' ? payload.patch : {};
    let next = { ...current, ...patch };
    if (patch.brief) next = mergeBrief(next, patch.brief);
    if (patch.brandKit) next = mergeBrandKit(next, patch.brandKit);
    if ('cover' in patch) next.cover = normalizeCover(patch.cover);
    if ('renderFit' in patch) next.renderFit = ['smart', 'blur', 'contain', 'cover'].includes(patch.renderFit) ? patch.renderFit : 'smart';
    if ('renderFx' in patch) next.renderFx = normalizeRenderFx(patch.renderFx);
    next.revision = current.revision + 1;
    next.updatedAt = nowIso();
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    return { project: next };
  }

  async draft(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const draft = makeDraft(current, { renderer: payload.renderer });
    const next = {
      ...current,
      strategies: draft.strategies,
      scenes: draft.scenes,
      script: draft.script,
      status: 'draft-ready',
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    return { project: next, draft };
  }

  async assetsimport(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const input = Array.isArray(payload.files) ? payload.files : [];
    if (!input.length) return { project: current, imported: [] };
    const dir = this.store.assetDir(current.id);
    await fs.mkdir(dir, { recursive: true });
    const used = new Set((current.assets ?? []).map((asset) => String(asset.name).toLowerCase()));
    const imported = [];
    for (const file of input) {
      const name = uniqName(file?.name || 'asset', used);
      const raw = String(file?.base64 ?? '');
      const base64 = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw;
      if (!base64) continue;
      const target = path.join(dir, name);
      await fs.writeFile(target, Buffer.from(base64, 'base64'));
      imported.push({
        id: `a-${Date.now().toString(36)}-${imported.length + 1}`,
        name,
        path: target,
        source: file?.source || '本地导入',
        sourceUrl: file?.sourceUrl || '',
        license: file?.license || 'unknown',
        mime: file?.mime || '',
        createdAt: nowIso(),
        usedInScenes: [],
      });
    }
    const next = {
      ...current,
      assets: [...(current.assets ?? []), ...imported],
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    return { project: next, imported };
  }

  async assetsdelete(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const asset = (current.assets ?? []).find((item) => item.id === payload.assetId);
    if (!asset) {
      const error = new Error('素材不存在或已被删除。');
      error.code = 'asset-not-found';
      throw error;
    }
    const matches = (value) => value && (value === asset.id || value === asset.name || value === asset.path);
    const scenes = (current.scenes ?? []).map((scene) => ({
      ...scene,
      sourceRefs: (scene.sourceRefs ?? []).filter((ref) => !matches(ref)),
    }));
    const brandKit = { ...(current.brandKit ?? {}) };
    if (matches(brandKit.logo)) brandKit.logo = '';
    if (matches(brandKit.font)) brandKit.font = '';
    const next = {
      ...current,
      assets: (current.assets ?? []).filter((item) => item.id !== asset.id),
      scenes,
      brandKit,
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });

    let fileRemoved = false;
    const assetDir = this.store.assetDir(current.id);
    if (asset.path && isInside(assetDir, asset.path)) {
      try {
        await fs.unlink(asset.path);
        fileRemoved = true;
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    return { project: next, deleted: true, fileRemoved, asset };
  }

  async assetpreview(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const asset = (current.assets ?? []).find((item) => item.id === payload.assetId);
    if (!asset) {
      const error = new Error('素材不存在或已被删除。');
      error.code = 'asset-not-found';
      throw error;
    }
    const mime = String(asset.mime || '').startsWith('image/') ? asset.mime : mimeFromPath(asset.path);
    if (!mime) {
      const error = new Error('该素材不是图片，无法生成图片预览。');
      error.code = 'not-image';
      throw error;
    }
    const buffer = await fs.readFile(asset.path);
    if (buffer.length > 12 * 1024 * 1024) {
      const error = new Error('图片超过 12 MB，无法生成预览。');
      error.code = 'asset-too-large';
      throw error;
    }
    return {
      dataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
      mime,
      bytes: buffer.length,
      name: asset.name,
    };
  }

  async qc(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const qc = analyzeQuality(current);
    const next = {
      ...current,
      qc,
      status: qc.ok ? 'qc-passed' : 'qc-needs-work',
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    return { project: next, qc };
  }

  async renderplan(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const plan = buildRenderPlan(current, { ratio: payload.ratio });
    const subtitles = buildSubtitles(current);
    const outDir = path.join(this.store.exportDir(current.id), 'plan');
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'render-plan.json'), `${JSON.stringify(plan, null, 2)}\n`, 'utf8');
    await fs.writeFile(path.join(outDir, 'subtitles.srt'), subtitles, 'utf8');
    const next = {
      ...current,
      renderPlan: plan,
      status: 'ready-to-render',
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    return { project: next, plan, subtitles, dir: outDir };
  }

  async export(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const plan = current.renderPlan ?? buildRenderPlan(current, { ratio: payload.ratio || '9:16' });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outDir = path.join(this.store.exportDir(current.id), `pack-${stamp}`);
    const assetDir = path.join(outDir, 'assets');
    await fs.mkdir(assetDir, { recursive: true });
    const manifest = {
      schema: 'edu-shot-export/v1',
      projectId: current.id,
      name: current.name,
      revision: current.revision,
      exportedAt: nowIso(),
      files: [
        'manifest.json',
        'project.json',
        'storyboard.json',
        'render-plan.json',
        'subtitles.srt',
        'copy.md',
        'sources.md',
        'qc-report.md',
      ],
    };
    await fs.writeFile(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    await fs.writeFile(path.join(outDir, 'project.json'), `${JSON.stringify(current, null, 2)}\n`, 'utf8');
    await fs.writeFile(path.join(outDir, 'storyboard.json'), `${JSON.stringify({ scenes: current.scenes ?? [], strategies: current.strategies ?? [] }, null, 2)}\n`, 'utf8');
    await fs.writeFile(path.join(outDir, 'render-plan.json'), `${JSON.stringify(plan, null, 2)}\n`, 'utf8');
    await fs.writeFile(path.join(outDir, 'subtitles.srt'), buildSubtitles(current), 'utf8');
    await fs.writeFile(path.join(outDir, 'copy.md'), buildCopyMarkdown(current), 'utf8');
    await fs.writeFile(path.join(outDir, 'sources.md'), buildSourcesMarkdown(current), 'utf8');
    const qc = current.qc ?? analyzeQuality(current);
    const qcReport = [
      '# 推广片质检报告',
      '',
      `- 评分：${qc.score}`,
      `- 通过：${qc.ok ? '是' : '否'}`,
      `- 时长：${qc.duration}s`,
      '',
      ...(qc.issues ?? []).map((issue) => `- [${issue.level}] ${issue.message}`),
    ].join('\n');
    await fs.writeFile(path.join(outDir, 'qc-report.md'), `${qcReport}\n`, 'utf8');
    for (const asset of current.assets ?? []) {
      try {
        const name = safeName(path.basename(asset.path || asset.name || 'asset'));
        await fs.copyFile(asset.path, path.join(assetDir, name));
      } catch {
        // A missing optional asset must not break the export package.
      }
    }
    const checksumFiles = [...manifest.files];
    for (const entry of await fs.readdir(assetDir).catch(() => [])) {
      checksumFiles.push(`assets/${entry}`);
    }
    await fs.writeFile(path.join(outDir, 'SHA256SUMS.txt'), await buildSha256Sums(checksumFiles, outDir), 'utf8');
    manifest.files.push('SHA256SUMS.txt');
    await fs.writeFile(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    const next = {
      ...current,
      exports: [
        ...(current.exports ?? []),
        { dir: outDir, at: nowIso(), revision: current.revision, files: manifest.files },
      ],
      status: 'exported',
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    return { project: next, dir: outDir, manifest };
  }

  async collectlocal(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const files = await collectLocal({ dir: payload.dir, max: payload.max ?? 30 });
    const existing = new Set((current.assets ?? []).map((asset) => String(asset.path).toLowerCase()));
    const imported = files
      .filter((file) => !existing.has(String(file.path).toLowerCase()))
      .map((file) => ({ ...file, id: `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` }));
    if (!imported.length) return { project: current, imported: [] };
    const next = {
      ...current,
      assets: [...(current.assets ?? []), ...imported],
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    return { project: next, imported };
  }

  async collecturl(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const assetDir = this.store.assetDir(current.id);
    const maxImages = Math.max(1, Math.min(12, Number(payload.maxImages) || 8));
    const { files, warnings, screenshotCaptured } = await gatherUrlFiles({
      url: payload.url,
      assetDir,
      maxImages,
      screenshot: payload.screenshot !== false,
      screenshotWidth: payload.screenshotWidth,
      screenshotHeight: payload.screenshotHeight,
    });
    const existingSources = new Set((current.assets ?? []).filter((asset) => asset.sourceUrl).map((asset) => String(asset.sourceUrl).toLowerCase()));
    const fresh = [];
    const skipped = [];
    for (const file of files) {
      const sourceKey = String(file.sourceUrl ?? '').toLowerCase();
      if (sourceKey && existingSources.has(sourceKey)) skipped.push(file);
      else fresh.push(file);
    }
    await Promise.all(skipped.map((file) => (file.path ? fs.rm(file.path, { force: true }).catch(() => {}) : null)));
    if (!fresh.length) {
      return { project: current, imported: [], skipped: skipped.length, screenshotCaptured, warnings };
    }
    const imported = fresh.map((file, index) => {
      const { kind, score, ...asset } = file;
      return {
        ...asset,
        id: `a-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 7)}`,
      };
    });
    const next = {
      ...current,
      assets: [...(current.assets ?? []), ...imported],
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    return { project: next, imported, skipped: skipped.length, screenshotCaptured, warnings };
  }

  async collectpreview(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const maxImages = Math.max(1, Math.min(12, Number(payload.maxImages) || 8));
    const batchId = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const assetDir = path.join(this.store.dataRoot, 'cache', 'collect', batchId);
    await fs.mkdir(assetDir, { recursive: true });
    void cleanupOldCollectBatches(this.store.dataRoot);
    try {
      const { files, warnings } = await gatherUrlFiles({
        url: payload.url,
        assetDir,
        maxImages,
        screenshot: payload.screenshot !== false,
        screenshotWidth: payload.screenshotWidth,
        screenshotHeight: payload.screenshotHeight,
      });
      const existingSources = new Set((current.assets ?? []).filter((asset) => asset.sourceUrl).map((asset) => String(asset.sourceUrl).toLowerCase()));
      const seenSources = new Set();
      const candidates = [];
      let skipped = 0;
      for (const file of files) {
        const sourceKey = String(file.sourceUrl ?? '').toLowerCase();
        if (sourceKey && (existingSources.has(sourceKey) || seenSources.has(sourceKey))) {
          skipped += 1;
          if (file.path) await fs.rm(file.path, { force: true }).catch(() => {});
          continue;
        }
        if (sourceKey) seenSources.add(sourceKey);
        candidates.push({
          id: `p${candidates.length + 1}`,
          name: file.name,
          fileName: path.basename(String(file.path ?? '')),
          source: file.source || '网页自动抓图',
          sourceUrl: file.sourceUrl || '',
          sourcePage: file.sourcePage || '',
          license: file.license || 'needs-review',
          mime: file.mime || mimeFromPath(file.path),
          bytes: Number(file.bytes) || 0,
          width: Number(file.width) || 0,
          height: Number(file.height) || 0,
          kind: file.kind || 'image',
          kindLabel: collectKindLabel(file.kind),
          score: Number(file.score) || 0,
          recommended: false,
        });
      }
      if (!candidates.length) {
        await fs.rm(assetDir, { recursive: true, force: true }).catch(() => {});
        const extra = skipped ? [`页面里的 ${skipped} 张图片已经在素材库里了`] : [];
        return { project: current, batch: null, skipped, warnings: [...warnings, ...extra] };
      }
      candidates.sort(
        (a, b) =>
          (b.score || 0) - (a.score || 0) ||
          b.width * b.height - a.width * a.height ||
          (b.bytes || 0) - (a.bytes || 0),
      );
      candidates.forEach((candidate, index) => {
        candidate.id = `p${index + 1}`;
        candidate.recommended = index < Math.min(3, candidates.length);
      });
      const record = {
        id: batchId,
        projectId: current.id,
        url: payload.url,
        createdAt: nowIso(),
        skipped,
        warnings,
        candidates,
      };
      await fs.writeFile(path.join(assetDir, 'batch.json'), `${JSON.stringify(record, null, 2)}\n`, 'utf8');
      return { project: current, batch: publicCollectBatch(record), skipped, warnings };
    } catch (error) {
      await fs.rm(assetDir, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
  }

  async collectcandidatepreview(payload = {}) {
    const { dir, batch } = await readCollectBatch(this.store, payload.batchId);
    if (payload.projectId && batch.projectId !== payload.projectId) {
      const error = new Error('抓图候选不属于当前项目，请重新抓取。');
      error.code = 'batch-mismatch';
      throw error;
    }
    const candidate = (batch.candidates ?? []).find((item) => item.id === payload.candidateId);
    if (!candidate) {
      const error = new Error('候选图不存在，请重新抓取。');
      error.code = 'candidate-not-found';
      throw error;
    }
    const file = path.join(dir, candidate.fileName);
    if (!isInside(dir, file)) {
      const error = new Error('候选图路径无效。');
      error.code = 'bad-candidate';
      throw error;
    }
    const mime = String(candidate.mime || '').startsWith('image/') ? candidate.mime : mimeFromPath(file);
    if (!mime) {
      const error = new Error('该候选不是图片，无法生成预览。');
      error.code = 'not-image';
      throw error;
    }
    const buffer = await fs.readFile(file).catch(() => null);
    if (!buffer) {
      const error = new Error('候选图文件不存在，请重新抓取。');
      error.code = 'candidate-not-found';
      throw error;
    }
    if (buffer.length > 12 * 1024 * 1024) {
      const error = new Error('图片超过 12 MB，无法生成预览。');
      error.code = 'candidate-too-large';
      throw error;
    }
    return {
      dataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
      mime,
      bytes: buffer.length,
      name: candidate.name,
    };
  }

  async collectcommit(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const { dir, batch } = await readCollectBatch(this.store, payload.batchId);
    if (batch.projectId !== current.id) {
      const error = new Error('抓图候选不属于当前项目，请重新抓取。');
      error.code = 'batch-mismatch';
      throw error;
    }
    const requested = new Set((Array.isArray(payload.ids) ? payload.ids : []).map(String));
    const selected = (batch.candidates ?? []).filter((candidate) => requested.has(candidate.id));
    if (!selected.length) {
      const error = new Error('请至少勾选一张图片后再确认入库。');
      error.code = 'no-selection';
      throw error;
    }
    const existingSources = new Set((current.assets ?? []).filter((asset) => asset.sourceUrl).map((asset) => String(asset.sourceUrl).toLowerCase()));
    const usedNames = new Set((current.assets ?? []).map((asset) => String(asset.name).toLowerCase()));
    const assetDir = this.store.assetDir(current.id);
    await fs.mkdir(assetDir, { recursive: true });
    const imported = [];
    let skipped = 0;
    for (const candidate of selected) {
      const sourceKey = String(candidate.sourceUrl ?? '').toLowerCase();
      if (sourceKey && existingSources.has(sourceKey)) {
        skipped += 1;
        continue;
      }
      const sourceFile = path.join(dir, candidate.fileName);
      if (!isInside(dir, sourceFile)) continue;
      const buffer = await fs.readFile(sourceFile).catch(() => null);
      if (!buffer) continue;
      const name = uniqName(candidate.name || 'web-image.png', usedNames);
      const target = path.join(assetDir, name);
      await fs.writeFile(target, buffer);
      const mime = String(candidate.mime || '').startsWith('image/') ? candidate.mime : mimeFromPath(target);
      imported.push({
        id: `a-${Date.now().toString(36)}-${imported.length}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        path: target,
        source: candidate.source || '网页自动抓图',
        sourceUrl: candidate.sourceUrl || '',
        sourcePage: candidate.sourcePage || '',
        license: candidate.license || 'needs-review',
        mime,
        bytes: buffer.length,
        width: Number(candidate.width) || 0,
        height: Number(candidate.height) || 0,
        createdAt: nowIso(),
        usedInScenes: [],
      });
      if (sourceKey) existingSources.add(sourceKey);
    }
    if (!imported.length) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      return { project: current, imported: [], skipped };
    }
    const next = {
      ...current,
      assets: [...(current.assets ?? []), ...imported],
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    return { project: next, imported, skipped };
  }

  async collectdiscard(payload = {}) {
    const dir = collectBatchDir(this.store, payload.batchId);
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    return { discarded: true };
  }

  async render(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const basePlan = payload.ratio
      ? buildRenderPlan(current, { ratio: payload.ratio })
      : (current.renderPlan ?? buildRenderPlan(current, { ratio: '9:16' }));
    const plan = {
      ...basePlan,
      style: { ...(basePlan.style ?? {}), fx: normalizeRenderFx(current.renderFx) },
    };
    const renderProject = { ...current, renderPlan: plan };
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outDir = path.join(this.store.exportDir(current.id), `render-${stamp}`);
    await fs.mkdir(outDir, { recursive: true });
    const result = await renderVideo(renderProject, {
      ...payload,
      ffmpegPath: payload.ffmpegPath || this.ffmpegPath || undefined,
      plan,
      outDir,
    });
    const next = {
      ...current,
      renderPlan: plan,
      renders: [
        ...(current.renders ?? []),
        {
          dir: outDir,
          at: nowIso(),
          revision: current.revision,
          video: result.video,
          format: plan.format,
          fit: current.renderFit || 'smart',
          fx: result.fx || plan.style?.fx || normalizeRenderFx(current.renderFx),
          width: plan.canvas?.width,
          height: plan.canvas?.height,
          silentVideo: result.silentVideo,
          cover: result.cover,
          covers: result.covers,
          subtitles: result.subtitles,
          hasAudio: result.hasAudio,
          audioPath: result.hasAudio ? (payload.audioPath ?? current.audioMix?.path ?? null) : null,
          ffmpeg: result.executable,
        },
      ],
      status: 'rendered',
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    return { project: next, render: result };
  }

  async renderpreview(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const renders = current.renders ?? [];
    const index = Number.isInteger(payload.index) ? payload.index : renders.length - 1;
    const item = renders[index];
    if (!item?.video) {
      const error = new Error('还没有可预览的渲染记录。');
      error.code = 'render-not-found';
      throw error;
    }
    const buffer = await fs.readFile(item.video);
    if (buffer.length > 40 * 1024 * 1024) {
      const error = new Error('视频超过 40 MB，无法内嵌预览，请用系统播放器打开。');
      error.code = 'render-too-large';
      throw error;
    }
    const mime = mimeFromPath(item.video) || 'video/mp4';
    return {
      path: item.video,
      size: buffer.length,
      mime,
      dataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
    };
  }

  async tts(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outDir = path.join(this.store.exportDir(current.id), `tts-${stamp}`);
    const voice = String(payload.voice || 'zh-CN-XiaoxiaoNeural');
    const rate = String(payload.rate || '+8%');
    const pitch = String(payload.pitch ?? '');
    const ffmpegPath = payload.ffmpegPath || this.ffmpegPath || VERIFIED_FFMPEG;
    const files = await generateTts({
      scenes: current.scenes ?? [],
      outputDir: outDir,
      voice,
      rate,
      pitch,
      edgeTtsPath: payload.edgeTtsPath,
      ffmpegPath,
      onProgress: typeof payload.onProgress === 'function' ? payload.onProgress : undefined,
    });
    const byScene = new Map(files.map((file) => [file.sceneId, file]));
    const scenes = (current.scenes ?? []).map((scene) => {
      const file = byScene.get(scene.id);
      if (!file?.duration) return scene;
      return { ...scene, duration: Math.max(1, Math.round((file.duration + 0.4) * 10) / 10) };
    });
    const next = {
      ...current,
      scenes,
      tts: { voice, rate, pitch, files, at: nowIso() },
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    return { project: next, files, outDir, voice, rate, pitch };
  }

  async composeaudio(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    let musicPath = String(payload.musicPath || '').trim();
    if (!musicPath && payload.musicAssetId) {
      const asset = (current.assets ?? []).find((item) => item.id === payload.musicAssetId);
      musicPath = asset?.path || '';
    }
    if (!musicPath) {
      const bed = (current.assets ?? []).find((asset) => /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(asset.path || asset.name));
      musicPath = bed?.path || '';
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outDir = path.join(this.store.exportDir(current.id), `audio-${stamp}`);
    const ffmpegPath = payload.ffmpegPath || this.ffmpegPath || VERIFIED_FFMPEG;
    const result = await composeAudio({
      files: current.tts?.files ?? [],
      musicPath,
      volume: payload.volume ?? 0.18,
      fadeIn: payload.fadeIn ?? 1,
      fadeOut: payload.fadeOut ?? 2,
      ducking: payload.ducking ?? false,
      loudnessTarget: payload.loudnessTarget,
      outputDir: outDir,
      ffmpegPath,
    });
    const next = {
      ...current,
      audioMix: {
        path: result.audio,
        musicPath,
        volume: Number(payload.volume ?? 0.18),
        duration: result.duration,
        at: nowIso(),
      },
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    return { project: next, audio: result.audio, voice: result.voice, duration: result.duration };
  }

  async pipelineprogress(payload = {}) {
    const file = pipelineProgressFile(this.dataRoot, payload.projectId);
    try {
      const progress = JSON.parse(await fs.readFile(file, 'utf8'));
      if (payload.runId && progress?.runId !== payload.runId) return { progress: null };
      return { progress };
    } catch {
      return { progress: null };
    }
  }

  async pipelinerender(payload = {}) {
    let current = await this.store.readProject(payload.projectId);
    let revision = current.revision;
    const steps = [];
    let ttsResult = null;
    let audioResult = null;
    let voiceTrack = null;
    const runId = String(payload.progressRunId || `run-${Date.now()}`);
    const totalScenes = (current.scenes ?? []).length;
    const progressPath = pipelineProgressFile(this.dataRoot, payload.projectId);
    const startedAt = nowIso();
    let progress = {
      runId,
      projectId: payload.projectId,
      running: true,
      stage: 'prepare',
      label: '准备生成',
      percent: 1,
      scene: 0,
      totalScenes,
      startedAt,
      updatedAt: startedAt,
    };
    let writeChain = Promise.resolve();
    let lastWriteAt = 0;
    const writeProgress = (patch = {}, force = false) => {
      progress = { ...progress, ...patch, updatedAt: nowIso() };
      const now = Date.now();
      if (!force && now - lastWriteAt < 120) return writeChain;
      lastWriteAt = now;
      const text = `${JSON.stringify(progress, null, 2)}\n`;
      writeChain = writeChain.then(() => atomicWrite(progressPath, text)).catch(() => {});
      return writeChain;
    };
    await writeProgress({}, true);

    try {
      if (!payload.skipTts) {
        await writeProgress({ stage: 'tts', label: 'edge-tts 配音', percent: 2, scene: 0 }, true);
        ttsResult = await this.tts({
          ...payload,
          baseRevision: revision,
          onProgress: ({ index, total }) => {
            const safeTotal = Math.max(1, Number(total) || totalScenes || 1);
            const safeIndex = Math.min(safeTotal, Math.max(0, Number(index) || 0));
            void writeProgress({
              stage: 'tts',
              label: `edge-tts 配音 · ${safeIndex}/${safeTotal}`,
              percent: 2 + (safeIndex / safeTotal) * 27,
              scene: safeIndex,
              totalScenes: totalScenes || safeTotal,
            });
          },
        });
        current = ttsResult.project;
        revision = current.revision;
        steps.push({ name: 'edge-tts 配音', ok: true, count: ttsResult.files.length });
        await writeProgress({ stage: 'tts', label: 'edge-tts 配音完成', percent: 30 }, true);
      } else {
        await writeProgress({ stage: 'tts', label: '已跳过配音', percent: 30 }, true);
      }

      if (!payload.skipMusic && (current.tts?.files?.length || ttsResult?.files?.length)) {
        await writeProgress({ stage: 'audio', label: '音乐床混音', percent: 32 }, true);
        audioResult = await this.composeaudio({ ...payload, baseRevision: revision });
        current = audioResult.project;
        revision = current.revision;
        steps.push({ name: '音乐床混音', ok: true, path: audioResult.audio });
        await writeProgress({ stage: 'audio', label: '音乐床混音完成', percent: 44 }, true);
      } else if (!payload.skipMusic) {
        // Pure music-bed mode (no narration): pass the bed straight to render.
        await writeProgress({ stage: 'audio', label: '纯配乐模式', percent: 44 }, true);
      } else if (ttsResult?.files?.length) {
        await writeProgress({ stage: 'audio', label: '配音拼接', percent: 32 }, true);
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const outDir = path.join(this.store.exportDir(current.id), `voice-${stamp}`);
        await fs.mkdir(outDir, { recursive: true });
        voiceTrack = await concatVoiceFiles({
          files: ttsResult.files,
          listFile: path.join(outDir, 'voice-list.txt'),
          output: path.join(outDir, 'voice-concat.mp3'),
          cwd: outDir,
          ffmpegPath: payload.ffmpegPath || this.ffmpegPath || VERIFIED_FFMPEG,
        });
        steps.push({ name: '配音拼接', ok: true, path: voiceTrack });
        await writeProgress({ stage: 'audio', label: '配音拼接完成', percent: 44 }, true);
      } else {
        await writeProgress({ stage: 'audio', label: '已跳过混音', percent: 44 }, true);
      }

      await writeProgress({ stage: 'render', label: 'MP4 编码', percent: 45, scene: 0, totalScenes }, true);
      const rendered = await this.render({
        ...payload,
        baseRevision: revision,
        audioPath: audioResult?.audio || voiceTrack || payload.audioPath || (payload.skipMusic ? null : current.audioMix?.path),
        onProgress: (event) => {
          const phase = event?.phase || 'segment';
          const fraction = Math.max(0, Math.min(1, Number(event?.fraction) || 0));
          const scene = Number(event?.scene) || 0;
          const scenes = Number(event?.totalScenes) || totalScenes;
          let percent = 45;
          let label = 'MP4 编码';
          if (phase === 'segment') {
            percent = 45 + fraction * 42;
            label = scenes > 1 ? `MP4 编码 · 分镜 ${scene || 1}/${scenes}` : 'MP4 编码';
          } else if (phase === 'concat') {
            percent = 87 + fraction * 2;
            label = '拼接视频';
          } else if (phase === 'audio') {
            percent = 89 + fraction * 3;
            label = '合成音轨';
          } else if (phase === 'cover') {
            percent = 92 + fraction * 5;
            label = '生成封面';
          } else if (phase === 'srt') {
            percent = 97 + fraction * 2;
            label = '写入字幕';
          } else {
            percent = 99;
            label = '收尾处理';
          }
          void writeProgress({ stage: 'render', label, percent, scene, totalScenes: scenes });
        },
      });
      current = rendered.project;
      steps.push({ name: 'MP4 编码', ok: true, path: rendered.render.video });
      await writeProgress({ stage: 'done', label: '生成完成', percent: 100, running: false, scene: totalScenes, totalScenes }, true);
      return {
        project: current,
        steps,
        render: rendered.render,
        tts: ttsResult ? { voice: ttsResult.voice, rate: ttsResult.rate, files: ttsResult.files } : null,
        audio: audioResult?.audio ?? null,
        voiceTrack: voiceTrack ?? null,
      };
    } catch (error) {
      await writeProgress({
        stage: 'error',
        label: '生成失败',
        running: false,
        error: error?.message ?? String(error),
      }, true);
      throw error;
    }
  }

  async remove(payload = {}) {
    const project = await this.store.deleteProject(payload.projectId);
    return { project, deleted: true };
  }

  async delete(payload = {}) {
    return this.remove(payload);
  }

  /** Pick the most recent render (or a caller-specified one) for verification/delivery. */
  async resolveRender(current, payload) {
    const renders = current.renders ?? [];
    const index = Number.isInteger(payload.renderIndex) ? payload.renderIndex : renders.length - 1;
    const item = renders[index];
    const videoPath = payload.videoPath || item?.video || '';
    if (!videoPath) {
      const error = new Error('还没有可验收的成片，请先执行 render 或 pipelinerender。');
      error.code = 'render-not-found';
      throw error;
    }
    const ffmpegPath = payload.ffmpegPath || this.ffmpegPath || (await resolveFfmpeg());
    return { item, videoPath, ffmpegPath };
  }

  /** Decode-level acceptance on the final MP4: report, contact sheets, waveform, publish copy, SHA256. */
  async verify(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const { item, videoPath, ffmpegPath } = await this.resolveRender(current, payload);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outDir = payload.outDir || path.join(this.store.exportDir(current.id), `verify-${stamp}`);
    const audioPath = payload.audioPath || item?.audioPath || (this.findAudioAsset(current)?.path ?? null);
    const result = await verifyFilm({
      ffmpegPath,
      videoPath,
      coverPath: payload.coverPath || item?.cover || null,
      audioPath,
      project: current,
      outDir,
      keyTimes: payload.keyTimes,
      storyboardTimes: payload.storyboardTimes,
      keyframeCount: payload.keyframeCount,
      shotsPerScene: payload.shotsPerScene,
    });
    return { ...result, videoPath, ffmpegPath };
  }

  /** One-click delivery: clean folder with the exact video/cover/SRT, contact sheets, report, copy and SHA256. */
  async deliver(payload = {}) {
    const current = await this.store.readProject(payload.projectId);
    const { item, videoPath, ffmpegPath } = await this.resolveRender(current, payload);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outDir = payload.outDir || path.join(this.store.exportDir(current.id), `deliver-${stamp}`);
    const base = String(current.name || 'film').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'film';
    const mediaFiles = [
      { from: videoPath, to: `${base}-${item?.width || 1080}x${item?.height || 1920}.mp4` },
      ...(item?.cover ? [{ from: item.cover, to: `${base}-封面.png` }] : []),
      ...(item?.subtitles ? [{ from: item.subtitles, to: `${base}-字幕.srt` }] : []),
    ];
    const audioPath = payload.audioPath || item?.audioPath || (this.findAudioAsset(current)?.path ?? null);
    const result = await verifyFilm({
      ffmpegPath,
      videoPath,
      coverPath: payload.coverPath || item?.cover || null,
      audioPath,
      project: current,
      outDir,
      mediaFiles,
      keyTimes: payload.keyTimes,
      storyboardTimes: payload.storyboardTimes,
      keyframeCount: payload.keyframeCount,
      shotsPerScene: payload.shotsPerScene,
    });
    const next = {
      ...current,
      deliveries: [...(current.deliveries ?? []), { dir: outDir, at: nowIso(), revision: current.revision, files: result.files }],
      status: 'delivered',
      revision: current.revision + 1,
      updatedAt: nowIso(),
    };
    if (payload.baseRevision !== undefined) {
      await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
    }
    return { ...result, project: payload.baseRevision !== undefined ? next : current, videoPath, ffmpegPath };
  }

  findAudioAsset(project) {
    return (project?.assets ?? []).find((asset) => /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(asset.path || asset.name)) ?? null;
  }

  /** Diagnose the bundled Windows computer-use backend and list visible windows. */
  async capturecheck(payload = {}) {
    const serverPath = payload.serverPath || findCuaServer(this.dataRoot);
    if (!serverPath) {
      throw Object.assign(new Error('未找到 DSH 内置 Windows computer-use 服务，无法自动抓桌面。'), { code: 'cua-not-found' });
    }
    const client = await new CuaClient(serverPath).start();
    try {
      const health = await cuaToolCall(client, 'health');
      const windows = payload.listWindows === false
        ? null
        : await cuaToolCall(client, 'list_windows', { includeInvisible: Boolean(payload.includeInvisible), maxWindows: payload.maxWindows || 50 });
      return {
        ok: true,
        serverPath,
        serverInfo: client.serverInfo,
        health: health.data,
        windows: windows?.data?.windows ?? [],
      };
    } finally {
      client.close();
    }
  }

  /**
   * Run a declarative CUA script with optional gdigrab recording of the real
   * pointer and clicks, then register the recording as a project asset.
   */
  async capturerecord(payload = {}) {
    const current = payload.projectId ? await this.store.readProject(payload.projectId) : null;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outDir = current ? this.store.assetDir(current.id) : path.join(this.dataRoot, 'captures');
    const output = payload.output || path.join(outDir, `capture-${stamp}.mp4`);
    const record = payload.record === false ? null : {
      output,
      durationMs: payload.durationMs ?? 8000,
      fps: payload.fps ?? 30,
      windowTitle: payload.windowTitle ?? '',
      offsetX: payload.offsetX ?? 0,
      offsetY: payload.offsetY ?? 0,
      videoSize: payload.videoSize ?? '',
      drawMouse: payload.drawMouse !== false,
      ffmpegPath: this.ffmpegPath || undefined,
    };
    const result = await runCaptureScript({
      steps: payload.steps ?? [],
      serverPath: payload.serverPath,
      record,
    });
    let project = current;
    let asset = null;
    if (current && result.recorded) {
      asset = {
        id: `a-${Date.now().toString(36)}-cap`,
        name: path.basename(output),
        path: output,
        source: '桌面自动抓图',
        sourceUrl: '',
        sourcePage: '',
        license: 'needs-review',
        mime: 'video/mp4',
        bytes: (await fs.stat(output)).size,
        createdAt: nowIso(),
        usedInScenes: [],
      };
      const next = {
        ...current,
        assets: [...(current.assets ?? []), asset],
        revision: current.revision + 1,
        updatedAt: nowIso(),
      };
      await this.store.writeProject(next, { expectedRevision: payload.baseRevision });
      project = next;
    }
    return {
      ok: true,
      output: result.recorded?.output ?? null,
      timeline: result.timeline,
      serverInfo: result.serverInfo,
      asset,
      project,
    };
  }

  async status() {
    return { ok: true, dataRoot: this.dataRoot, service: 'shot-workbench', at: nowIso() };
  }
}

export function isStoreError(error) {
  return error instanceof StoreError;
}
