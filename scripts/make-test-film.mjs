import path from 'node:path';
import fs from 'node:fs/promises';
import { Store, defaultDataRoot } from '../lib/store.js';
import { ShotService } from '../lib/service.js';
import { runShotAction } from '../lib/actions.js';
import { CuaClient, findCuaServer, cuaToolCall } from '../lib/capture.js';

const dataRoot = defaultDataRoot();
const store = new Store({ dataRoot });
const service = new ShotService({ store, dataRoot });
await service.init();

const act = async (action, payload = {}) => {
  const res = await runShotAction(service, action, payload);
  if (!res.ok) throw new Error(`${action}: ${res.message}`);
  return res.data;
};

const projectId = process.argv[2] || 's-c0016cf7';
const get = async () => (await act('get', { projectId })).project;

// 1) 诊断 CUA 底座与可见窗口
const check = await act('capturecheck', {});
console.log('1) capturecheck:', check.health?.uiAutomation, 'sendInput:', check.health?.sendInput, 'windows:', check.windows?.length);

// 2) 自动操作「三尺讲台」界面并录真实光标点击
// 坐标来自 CUA find（物理像素），全程无人值守；只打开弹窗并取消，不写入业务数据
const dshWin = check.windows?.find((w) => w.name === 'DeepSeek Harness');
const dshPid = dshWin?.processId || 1756;
// 录制前先把 DSH 切到三尺讲台并打开「新建课程」弹窗，保证录屏 0 秒即呈现弹窗主体，
// 这样每个分镜（循环取录屏前段）都能展示完整的三尺讲台界面。
const prep = async (x, y) => {
  const c = await new CuaClient(findCuaServer()).start();
  try {
    await cuaToolCall(c, 'click', { x, y, dispatch: 'foreground' });
  } finally {
    c.close();
  }
};
await prep(140, 334);
await new Promise((r) => setTimeout(r, 900));
await prep(1775, 124);
await new Promise((r) => setTimeout(r, 700));

// 弹窗内交互：选课程类型 → 填课程名 → 取消 → 切共享/我的课程 → 再打开弹窗收尾
const steps = [
  { action: 'activate_window', args: { processId: dshPid } },
  { action: 'move', args: { x: 1030, y: 340 } },
  { action: 'wait', ms: 350 },
  { action: 'click', args: { x: 1030, y: 340, dispatch: 'foreground' } },
  { action: 'wait', ms: 600 },
  { action: 'move', args: { x: 900, y: 490 } },
  { action: 'wait', ms: 300 },
  { action: 'click', args: { x: 900, y: 490, dispatch: 'foreground' } },
  { action: 'wait', ms: 300 },
  { action: 'type_text', args: { text: 'AI 智能备课演示', method: 'clipboard' } },
  { action: 'wait', ms: 800 },
  { action: 'move', args: { x: 810, y: 340 } },
  { action: 'wait', ms: 300 },
  { action: 'click', args: { x: 810, y: 340, dispatch: 'foreground' } },
  { action: 'wait', ms: 600 },
  { action: 'move', args: { x: 1066, y: 781 } },
  { action: 'wait', ms: 250 },
  { action: 'click', args: { x: 1066, y: 781, dispatch: 'foreground' } },
  { action: 'wait', ms: 600 },
  { action: 'move', args: { x: 413, y: 220 } },
  { action: 'wait', ms: 250 },
  { action: 'click', args: { x: 413, y: 220, dispatch: 'foreground' } },
  { action: 'wait', ms: 700 },
  { action: 'move', args: { x: 333, y: 220 } },
  { action: 'wait', ms: 250 },
  { action: 'click', args: { x: 333, y: 220, dispatch: 'foreground' } },
  { action: 'wait', ms: 700 },
  { action: 'move', args: { x: 1775, y: 124 } },
  { action: 'wait', ms: 250 },
  { action: 'click', args: { x: 1775, y: 124, dispatch: 'foreground' } },
  { action: 'wait', ms: 900 },
];

let before = await get();
const rec = await act('capturerecord', {
  projectId,
  baseRevision: before.revision,
  steps,
  durationMs: 14000,
  fps: 30,
  windowTitle: 'DeepSeek Harness',
  offsetX: 672,
  offsetY: 8,
  videoSize: '576x1024',
  drawMouse: true,
});
console.log('2) capturerecord:', rec.output, 'timeline:', rec.timeline?.length, 'asset:', rec.asset?.name);
if (!rec.asset?.path) throw new Error('未生成录屏素材');

// 3) 把录屏素材写入每个分镜的 sourceRefs，并设 cover 裁切铺满（内容充满画面）
before = await get();
const videoAssetId = rec.asset.id;
const scenes = (before.scenes ?? []).map((scene) => ({
  ...scene,
  sourceRefs: [videoAssetId, ...(scene.sourceRefs ?? []).filter((ref) => ref !== videoAssetId)],
}));
const updated = await act('update', {
  projectId,
  baseRevision: before.revision,
  patch: { scenes, renderFit: 'cover', renderFx: 'clean' },
});
console.log('3) update: renderFit=', updated.project.renderFit, 'renderFx=', updated.project.renderFx, 'scenes=', updated.project.scenes?.length);

// 4) 渲染计划 + 一键成片（配音/配乐/字幕/封面/编码的完整管线）
const plan = await act('renderplan', { projectId, baseRevision: updated.project.revision, ratio: '9:16' });
console.log('4) renderplan:', plan.dir || plan.plan?.format || 'ok');
let cur = await get();
const pipe = await act('pipelinerender', { projectId, baseRevision: cur.revision, ratio: '9:16' });
console.log('5) pipelinerender:', pipe.steps?.map((s) => s.name).join(' -> '), 'video:', pipe.render?.video);

// 6) 验收 + 交付
cur = await get();
const verify = await act('verify', { projectId, baseRevision: cur.revision });
console.log('6) verify:', verify.report?.probe?.width + 'x' + verify.report?.probe?.height, verify.report?.probe?.duration + 's');
cur = await get();
const deliver = await act('deliver', { projectId, baseRevision: cur.revision });
console.log('7) deliver:', deliver.dir);

const final = await get();
const latest = (final.renders ?? []).slice(-1)[0];
console.log('FINAL:', latest?.video, 'fit=', latest?.fit, 'fx=', latest?.fx, 'size=', latest?.video ? (await fs.stat(latest.video)).size : 0);
